import { die, type Rng } from './dice';
import { DUNGEON_TRAPS, type DungeonTrap } from './dungeon';
import type { HazardId } from './hazards';
import type { EncounterResult } from './encounters';
import type { TreasureRoll } from './treasure';

export const DUNGEON_THEMES = {
  tomb: { name: 'Buried tomb', quirk: 'The builders hid a second route for funerary processions.', rooms: ['Embalming chamber', 'Family crypt', 'Offering hall', 'Ossuary', 'Mourning chapel'], goal: 'Recover a sealed burial relic.' },
  stronghold: { name: 'Fallen stronghold', quirk: 'The last defenders broke through their own walls to escape.', rooms: ['Guardroom', 'Armory', 'Barracks', 'Mess hall', 'Watch post'], goal: 'Reach the old commander’s vault.' },
  temple: { name: 'Forgotten temple', quirk: 'Ritual inscriptions change where water touches the walls.', rooms: ['Cloister', 'Sacristy', 'Pilgrim hall', 'Offering room', 'Shrine'], goal: 'Find the inner sanctuary and its altar.' },
  mine: { name: 'Abandoned mine', quirk: 'The miners struck a cavern and sealed the branch from the inside.', rooms: ['Assay room', 'Ore yard', 'Lift chamber', 'Rest alcove', 'Tool store'], goal: 'Discover what the last crew uncovered.' },
  caverns: { name: 'Crystal caverns', quirk: 'A subterranean stream cuts through the oldest chambers.', rooms: ['Crystal gallery', 'Flooded grotto', 'Fissure', 'Echo chamber', 'Still pool'], goal: 'Find the source of the stream.' },
  vault: { name: 'Hidden vault', quirk: 'The builders used decoy chambers and concealed service passages.', rooms: ['Counting room', 'Inspection hall', 'Decoy vault', 'Strongroom', 'Service chamber'], goal: 'Reach the real vault.' },
  arcane: { name: 'Arcane laboratory', quirk: 'An experiment permanently changed gravity in part of the site.', rooms: ['Observation room', 'Specimen cell', 'Workshop', 'Library', 'Containment chamber'], goal: 'Find the sealed experiment.' },
} as const;

export type DungeonTheme = keyof typeof DUNGEON_THEMES;
type ConnectionKind = 'Passage' | 'Door' | 'Secret door' | 'Stairs';
type ChamberShape = 'Square' | 'Rectangle' | 'Circle' | 'Octagon' | 'Trapezoid' | 'Junction';
type Stock = 'Dominant inhabitant' | 'Ally or pet' | 'Wandering creature' | 'Hazard' | 'Obstacle' | 'Trap' | 'Trick' | 'Quiet room';

export interface DungeonRoom {
  id: number;
  x: number;
  y: number;
  name: string;
  shape: ChamberShape;
  width: number;
  length: number;
  stock: Stock;
  treasure?: 'Incidental treasure' | 'Hoard';
  trap?: DungeonTrap;
  hazard?: HazardId;
  occupants?: string;
  stockedEncounter?: EncounterResult;
  encounterId?: string;
  encounterResolved?: boolean;
  loot?: { treasure?: TreasureRoll; claimed: boolean };
  detail?: string;
  visited?: boolean;
  notes?: string;
}

export interface Dungeon {
  id: string;
  name: string;
  theme: DungeonTheme;
  rooms: DungeonRoom[];
  links: { from: number; to: number; kind: ConnectionKind }[];
  entrances: number[];
  goal: number;
}

const STARTS: [ChamberShape, number, number, ConnectionKind[]][] = [
  ['Square', 20, 20, ['Passage', 'Passage', 'Passage', 'Passage']],
  ['Square', 20, 20, ['Door', 'Door', 'Passage']],
  ['Square', 40, 40, ['Door', 'Door', 'Door']],
  ['Rectangle', 80, 20, ['Passage', 'Passage', 'Passage', 'Passage', 'Door', 'Door']],
  ['Rectangle', 20, 40, ['Passage', 'Passage', 'Passage', 'Passage']],
  ['Circle', 40, 40, ['Passage', 'Passage', 'Passage', 'Passage']],
  ['Circle', 40, 40, ['Passage', 'Passage', 'Passage', 'Passage']],
  ['Square', 20, 20, ['Door', 'Door', 'Passage', 'Secret door']],
  ['Junction', 10, 10, ['Passage', 'Passage', 'Passage']],
  ['Junction', 10, 10, ['Passage', 'Passage', 'Passage', 'Passage']],
];
const CHAMBERS: [number, ChamberShape, number, number][] = [
  [2, 'Square', 20, 20], [4, 'Square', 30, 30], [6, 'Square', 40, 40],
  [9, 'Rectangle', 20, 30], [12, 'Rectangle', 30, 40], [14, 'Rectangle', 40, 50],
  [15, 'Rectangle', 50, 80], [16, 'Circle', 30, 30], [17, 'Circle', 50, 50],
  [18, 'Octagon', 40, 40], [19, 'Octagon', 60, 60], [20, 'Trapezoid', 40, 60],
];
const STOCK: [number, Stock, DungeonRoom['treasure']?][] = [
  [8, 'Dominant inhabitant'], [15, 'Dominant inhabitant', 'Hoard'],
  [27, 'Ally or pet'], [33, 'Ally or pet', 'Hoard'], [42, 'Wandering creature'],
  [50, 'Wandering creature', 'Hoard'], [58, 'Hazard', 'Incidental treasure'],
  [63, 'Obstacle'], [73, 'Trap'], [76, 'Trap', 'Hoard'], [80, 'Trick'],
  [88, 'Quiet room'], [94, 'Hazard'], [100, 'Quiet room', 'Hoard'],
];
const FEATURES = ['A narrow ledge overlooks the room.', 'An underground stream divides the floor.', 'An older wall is exposed by a collapse.', 'A waist-high stone platform breaks up the floor.', 'Cracks in the ceiling admit a faint draft.'];
const HAZARDS: HazardId[] = ['brownMold', 'yellowMold', 'fireballFungus', 'webs', 'poisonGas'];
const TRAPS = Object.keys(DUNGEON_TRAPS) as DungeonTrap[];
const DIRECTIONS = [[1, 0], [0, 1], [-1, 0], [0, -1]] as const;
const random = <T>(rng: Rng, items: readonly T[]): T => items[die(items.length, rng) - 1];

export function generateDungeon(rng: Rng, id: string, name: string, theme: DungeonTheme, size: number, stockCreature: () => string | EncounterResult | undefined): Dungeon {
  const definition = DUNGEON_THEMES[theme];
  const count = Number.isFinite(size) ? Math.min(20, Math.max(4, Math.floor(size))) : 8;
  const start = die(10, rng);
  const [shape, width, length, connections] = STARTS[start - 1];
  const rooms: DungeonRoom[] = [{
    id: 1, x: 0, y: 0, name: 'Main entrance', shape, width, length, stock: 'Quiet room',
    detail: start === 4 ? 'Pillars run down the middle.' : start === 7 ? 'A well sits at the center.' : undefined,
  }];
  const links: Dungeon['links'] = [];
  const availableEntranceLinks = [...connections];
  availableEntranceLinks.splice(die(availableEntranceLinks.length, rng) - 1, 1);
  while (rooms.length < count) {
    const edges = rooms.flatMap((room) => DIRECTIONS
      .map(([dx, dy]) => ({ from: room, x: room.x + dx, y: room.y + dy }))
      .filter(({ x, y }) => !rooms.some((other) => other.x === x && other.y === y)));
    const fromEntrance = edges.filter(({ from }) => from.id === 1);
    const permitted = edges.filter(({ from }) => from.id !== 1);
    const edge = random(rng, availableEntranceLinks.length && fromEntrance.length ? fromEntrance : permitted.length ? permitted : edges);
    const chamberRoll = die(20, rng);
    const [, roomShape, w, l] = CHAMBERS.find(([ceiling]) => chamberRoll <= ceiling)!;
    const stockRoll = die(100, rng);
    const [, stock, treasure] = STOCK.find(([ceiling]) => stockRoll <= ceiling)!;
    const occupants = stock === 'Dominant inhabitant' || stock === 'Ally or pet' || stock === 'Wandering creature' ? stockCreature() : undefined;
    const room: DungeonRoom = {
      id: rooms.length + 1, x: edge.x, y: edge.y, name: random(rng, definition.rooms),
      shape: roomShape, width: w, length: l, stock, treasure,
      trap: stock === 'Trap' ? random(rng, TRAPS) : undefined,
      hazard: stock === 'Hazard' ? random(rng, HAZARDS) : undefined,
      occupants: typeof occupants === 'string' ? occupants : occupants?.summary,
      stockedEncounter: typeof occupants === 'object' ? occupants : undefined,
      detail: stock === 'Obstacle' ? 'Rubble blocks the easiest route through the chamber.'
        : stock === 'Trick' ? 'An apparent exit is an illusion. Its reflection shows a clue to the real way through.'
          : die(6, rng) <= 2 ? random(rng, FEATURES) : undefined,
    };
    const passageRoll = die(20, rng);
    const kind = edge.from.id === 1 && availableEntranceLinks.length ? availableEntranceLinks.shift()!
      : passageRoll <= 5 ? 'Door' : passageRoll >= 20 ? 'Stairs' : 'Passage';
    links.push({ from: edge.from.id, to: room.id, kind });
    // Adjacent rooms can share a hidden route back to a previously generated area.
    const extra = rooms.filter((other) => other.id !== edge.from.id && Math.abs(other.x - room.x) + Math.abs(other.y - room.y) === 1);
    if (extra.length && die(6, rng) <= 3) links.push({ from: random(rng, extra).id, to: room.id, kind: 'Secret door' });
    rooms.push(room);
  }

  const distances = new Map<number, number>([[1, 0]]);
  const frontier = [1];
  for (const from of frontier) {
    for (const link of links) {
      const to = link.from === from ? link.to : link.to === from ? link.from : null;
      if (to == null || distances.has(to)) continue;
      distances.set(to, distances.get(from)! + 1);
      frontier.push(to);
    }
  }
  const goal = frontier[frontier.length - 1];
  const sideEntrance = rooms.find((room) => room.id !== 1 && room.id !== goal
    && DIRECTIONS.some(([dx, dy]) => !rooms.some((other) => other.x === room.x + dx && other.y === room.y + dy)));
  return { id, name: name.trim() || definition.name, theme, rooms, links, entrances: sideEntrance ? [1, sideEntrance.id] : [1], goal };
}
