import type { Size } from '../state/types';
import type { TerrainType } from './terrain';
import { TERRAIN } from './terrain';
import { SRD_CREATURES } from './encounterData';
import { BOOK_CREATURES } from './bookData';
import { die, rollExpr, type Rng } from './dice';
import type { DungeonTheme } from './dungeonGenerator';

// ---------------------------------------------------------------- danger and when to roll

export type Danger = 'safe' | 'low' | 'moderate' | 'high' | 'deadly';
export const DANGERS: Danger[] = ['safe', 'low', 'moderate', 'high', 'deadly'];

/** 2024 DMG encounter difficulties, plus anything over the High budget. */
export type Difficulty = 'trivial' | 'low' | 'moderate' | 'high' | 'beyond';
export const DIFFICULTY_LABEL: Record<Difficulty, string> = { trivial: 'Trivial', low: 'Low', moderate: 'Moderate', high: 'High', beyond: 'Beyond High' };

export interface DangerInfo {
  label: string;
  examples: string;
  /** Hours between checks while on the move, stationary, or resting. */
  travelHours: number;
  exposedHours: number;
  shelteredHours: number;
  /** Dungeon or ruin: 10-minute exploration turns between checks. */
  everyTurns: number;
  /** An encounter happens on a d20 total of this or higher. */
  on: number;
  /** The difficulty the table's group sizes are built for. */
  builtFor: Exclude<Difficulty, 'trivial'>;
  /** Share of the d100 table given to non-hostile meetings and signs. */
  peaceful: number;
}

/**
 * Table rule. The 2024 DMG says to roll on a random encounter table but leaves how often to the DM;
 * this follows the classic d20 check (an encounter on 18 or higher) and scales it with the danger
 * of the place.
 */
export const DANGER: Record<Danger, DangerInfo> = {
  safe: { label: 'Safe', examples: 'patrolled roads, farmland, inside town walls', travelHours: 12, exposedHours: 12, shelteredHours: 12, everyTurns: 6, on: 20, builtFor: 'low', peaceful: 0.6 },
  low: { label: 'Low', examples: 'borderlands, quiet forests, well-travelled trade routes', travelHours: 8, exposedHours: 4, shelteredHours: 8, everyTurns: 4, on: 19, builtFor: 'low', peaceful: 0.4 },
  moderate: { label: 'Moderate', examples: 'untamed wilderness, abandoned ruins, the Underdark’s edges', travelHours: 4, exposedHours: 2, shelteredHours: 4, everyTurns: 3, on: 18, builtFor: 'moderate', peaceful: 0.25 },
  high: { label: 'High', examples: 'monster hunting grounds, war zones, deep caverns', travelHours: 3, exposedHours: 2, shelteredHours: 4, everyTurns: 2, on: 16, builtFor: 'high', peaceful: 0.12 },
  deadly: { label: 'Deadly', examples: 'a dragon’s domain, a demon-haunted waste, an infested dungeon', travelHours: 2, exposedHours: 1, shelteredHours: 2, everyTurns: 1, on: 15, builtFor: 'beyond', peaceful: 0.05 },
};

/** Lowest natural d20 that finds an encounter with this modifier. A natural 20 always does. */
export const naturalNeeded = (on: number, mod: number): number => Math.max(2, Math.min(20, on - mod));

/** The chance that a single check finds an encounter, given a net modifier to the d20. */
export function checkChance(on: number, mod: number): number {
  return (21 - naturalNeeded(on, mod)) / 20;
}

/** Expected encounters per 24 hours (overland) at a danger level and modifier. */
export const encountersPerDay = (d: Danger, mod = 0): number => (24 / DANGER[d].travelHours) * checkChance(DANGER[d].on, mod);

export interface CheckConditions {
  activity: 'travel' | 'camp' | 'rest' | 'explore';
  night: boolean;
  /** A campfire or other light burning while it's dark. */
  lightAtNight: boolean;
  pace?: 'slow' | 'normal' | 'fast';
  goodRoad: boolean;
  /** Heavy rain or snow, a blizzard or strong wind. */
  foulWeather: boolean;
  /** Behind walls or in a cave mouth, or a magical shelter. */
  sheltered: boolean;
  underground: boolean;
  /** Pack animals, wagons or more than 6 travellers. */
  bigGroup: boolean;
  stuck?: boolean;
  obviousSigns?: boolean;
}

/** Exploration uses its own turn counter. Camp and rest use the same elapsed-time counter as travel. */
export function encounterIntervalMinutes(danger: Danger, c: Pick<CheckConditions, 'activity' | 'sheltered' | 'stuck'>): number {
  const d = DANGER[danger];
  if (c.activity === 'explore') return d.everyTurns * 10;
  if (c.activity === 'travel') return d.travelHours * 60;
  return (c.sheltered && !c.stuck ? d.shelteredHours : d.exposedHours) * 60;
}

export function nextEncounterMinutes(interval: number, banked: number): number {
  return Math.max(1, interval - banked);
}

/** Risk with the selected table and conditions held constant for the stated duration. */
export function encounterRisk(table: EncounterTable, conditions: CheckConditions, minutes: number, banked: number) {
  const interval = encounterIntervalMinutes(table.danger, conditions);
  const first = conditions.activity === 'explore'
    ? Math.max(10, interval - banked)
    : nextEncounterMinutes(interval, banked);
  const checks = minutes < first ? 0 : 1 + Math.floor((minutes - first) / interval);
  const mod = checkModifiers(conditions).reduce((sum, m) => sum + m.value, 0);
  const check = checkChance(DANGER[table.danger].on, mod);
  let creatureShare = 0;
  let hostileShare = 0;
  for (const row of table.rows) {
    if (row.kind !== 'creature' || !row.creature || !row.count) continue;
    const share = (row.to - row.from + 1) / 100;
    creatureShare += share;
    hostileShare += share * attitudeThresholds(row.creature.align).hostileUpTo / 20;
  }
  const atLeastOne = (p: number) => 1 - (1 - p) ** checks;
  return { checks, encounter: atLeastOne(check), creature: atLeastOne(check * creatureShare), hostile: atLeastOne(check * hostileShare) };
}

export interface CheckMod {
  label: string;
  value: number;
  why: string;
}

/** Table rule: conditions that make an encounter more (+) or less (−) likely on the d20 check. */
export function checkModifiers(c: CheckConditions): CheckMod[] {
  const out: CheckMod[] = [];
  if (c.underground && (c.activity === 'camp' || c.activity === 'rest') && !c.sheltered) {
    out.push({ label: 'Exposed underground', value: 1, why: 'creatures can reach an open camp at any hour' });
  }
  if (c.night && !c.underground) out.push({ label: 'Night', value: 1, why: 'predators and worse hunt after dark' });
  if (c.lightAtNight && (c.night || c.underground) && c.activity !== 'travel' && !c.sheltered) out.push({ label: 'Light in the dark', value: 1, why: 'a fire or lantern can be seen from far off' });
  if (c.activity === 'travel' && c.pace === 'fast') out.push({ label: 'Fast pace', value: 1, why: 'a hurrying party is noisy and careless' });
  if (c.activity === 'travel' && c.pace === 'slow') out.push({ label: 'Slow pace', value: -1, why: 'moving carefully, the party can travel stealthily' });
  if (c.activity === 'travel' && c.goodRoad) out.push({ label: 'Good road', value: -1, why: 'roads are patrolled and cleared' });
  if (c.foulWeather && !c.underground) out.push({ label: 'Foul weather', value: -1, why: 'most creatures shelter from storms' });
  if (c.sheltered && c.activity !== 'travel') out.push({ label: 'Sheltered camp', value: -1, why: 'walls or rock hide the camp' });
  if (c.stuck && c.activity !== 'travel') out.push({ label: 'Stuck in place', value: 2, why: 'creatures have more time to find and approach the stranded party' });
  if (c.obviousSigns && c.activity !== 'travel') out.push({ label: 'Obvious signs', value: 1, why: 'noise or a trail gives creatures a way to find the party' });
  if (c.bigGroup) out.push({ label: 'Large group', value: 1, why: 'wagons, animals or a crowd are hard to hide' });
  return out;
}

// ---------------------------------------------------------------- creatures

/**
 * 5etools bestiary files checked for random encounters: how many creatures each adds that have
 * environment tags, aren't named individuals, and aren't already in the 2024 Monster Manual.
 */
export const RECOMMENDED_BESTIARIES: { file: string; name: string; kind: 'core' | 'campaign' | 'skip'; why: string }[] = [
  { file: 'bestiary-xmm.json', name: 'Monster Manual (2025)', kind: 'core', why: 'the rest of the 2024 Monster Manual: 136 creatures beyond the SRD ones, with environments. Built in.' },
  { file: 'bestiary-mpmm.json', name: 'Monsters of the Multiverse', kind: 'core', why: '227 creatures with environments: drow, duergar, gnolls, giants, hags, fiends and more. Fills almost every gap at levels 11–20. Built in.' },
  { file: 'bestiary-fraif.json', name: 'Forgotten Realms: Adventures in Faerûn', kind: 'core', why: '32 creatures for 2024 rules: deep and spirit dragons, Lolth’s drow, araneas, rusted constructs, Zhentarim. Built in.' },
  { file: 'bestiary-rhw.json', name: 'Ravenloft: The Horrors Within', kind: 'campaign', why: '47 horror creatures (star spawn, mi-go, strigoi, death’s heads). Built in, off by default: switch it on for gothic or cosmic horror games.' },
  { file: 'bestiary-au.json', name: 'Arcana Unleashed', kind: 'campaign', why: '18 creatures, mostly specialist archmages and living spells for magic-heavy cities. Built in, off by default.' },
  { file: 'bestiary-wow.json', name: 'World of Warcraft', kind: 'skip', why: 'a crossover setting (murlocs, felguards, dragonflights). Only for that setting.' },
  { file: 'bestiary-mm.json, -vgm.json, -mtf.json', name: '2014 books', kind: 'skip', why: 'almost everything is reprinted in the 2024 Monster Manual or Monsters of the Multiverse; reprints are skipped automatically.' },
  { file: 'adventure files (cos, toa, skt…)', name: 'Adventures', kind: 'skip', why: 'their creatures have no environment tags, so they can be hunted but never appear in tables; many are named NPCs.' },
];

export interface EncounterCreature {
  name: string;
  cr: string;
  size: Size;
  type: string;
  align: 'E' | 'G' | 'N' | 'U';
  /** 5etools environments: terrains, plus 'any' and 'underwater'. */
  env: string[];
  source?: string;
  /** L legendary, N named individual, s swims, f flies. */
  flags?: string;
}

const SIZE: Record<string, Size> = { T: 'Tiny', S: 'Small', M: 'Medium', L: 'Large', H: 'Huge', G: 'Gargantuan' };

export const SRD_POOL: EncounterCreature[] = SRD_CREATURES.map(([name, cr, size, type, align, env, flags]) => ({ name, cr, size: SIZE[size] ?? 'Medium', type, align, env: env.split(' '), source: 'SRD 5.2', flags }));

/** Creatures from other books, built in so the tables work without importing anything. */
export const BOOKS: { src: string; name: string; core: boolean; blurb: string }[] = [
  { src: 'XMM', name: 'Monster Manual (2025)', core: true, blurb: 'the rest of the 2024 Monster Manual' },
  { src: 'MPMM', name: 'Monsters of the Multiverse', core: true, blurb: 'drow, duergar, gnolls, giants, hags, fiends and more' },
  { src: 'FRAiF', name: 'Forgotten Realms: Adventures in Faerûn', core: true, blurb: 'deep and spirit dragons, Lolth’s drow, Zhentarim' },
  { src: 'RHW', name: 'Ravenloft: The Horrors Within', core: false, blurb: 'gothic and cosmic horror' },
  { src: 'AU', name: 'Arcana Unleashed', core: false, blurb: 'specialist archmages and living spells' },
];
export const DEFAULT_BOOKS = BOOKS.filter((b) => b.core).map((b) => b.src);
export const BOOK_POOL: Record<string, EncounterCreature[]> = Object.fromEntries(
  Object.entries(BOOK_CREATURES).map(([src, rows]) => [src, rows.map(([name, cr, size, type, align, env, flags]) => ({ name, cr, size: SIZE[size] ?? 'Medium', type, align, env: env.split(' '), source: src, flags }))]),
);

/** Experience points by Challenge Rating. */
export const CR_XP: Record<string, number> = {
  '0': 10, '1/8': 25, '1/4': 50, '1/2': 100, '1': 200, '2': 450, '3': 700, '4': 1100, '5': 1800, '6': 2300, '7': 2900, '8': 3900, '9': 5000, '10': 5900,
  '11': 7200, '12': 8400, '13': 10000, '14': 11500, '15': 13000, '16': 15000, '17': 18000, '18': 20000, '19': 22000, '20': 25000, '21': 33000,
  '22': 41000, '23': 50000, '24': 62000, '25': 75000, '26': 90000, '27': 105000, '28': 120000, '29': 135000, '30': 155000,
};
export const xpFor = (cr: string): number => CR_XP[cr] ?? 0;

/** 2024 DMG: XP Budget per Character (Low, Moderate, High) by party level. */
export const XP_BUDGET: [number, number, number][] = [
  [50, 75, 100], [100, 150, 200], [150, 225, 400], [250, 375, 500], [500, 750, 1100], [600, 1000, 1400], [750, 1300, 1700], [1000, 1700, 2100],
  [1300, 2000, 2600], [1600, 2300, 3100], [1900, 2900, 4100], [2200, 3700, 4700], [2600, 4200, 5400], [2900, 4900, 6200], [3300, 5400, 7800],
  [3800, 6100, 9800], [4500, 7200, 11700], [5000, 8700, 14200], [5500, 10700, 17200], [6400, 13200, 22000],
];

export interface Party {
  level: number;
  size: number;
}

export function budget(p: Party, d: Exclude<Difficulty, 'trivial'>): number {
  const row = XP_BUDGET[Math.max(1, Math.min(20, Math.round(p.level))) - 1];
  const n = Math.max(1, p.size);
  if (d === 'beyond') return Math.round(row[2] * 1.5) * n;
  return row[d === 'low' ? 0 : d === 'moderate' ? 1 : 2] * n;
}

export function difficultyOf(xp: number, p: Party): Difficulty {
  if (xp > budget(p, 'high')) return 'beyond';
  if (xp > budget(p, 'moderate')) return 'high';
  if (xp > budget(p, 'low')) return 'moderate';
  if (xp >= budget(p, 'low') * 0.5) return 'low';
  return 'trivial';
}

/** Which creature environments live in each terrain. */
const TERRAIN_ENV: Record<TerrainType, string[]> = {
  arctic: ['arctic'], coastal: ['coastal'], desert: ['desert'], forest: ['forest'], grassland: ['grassland'], hill: ['hill'], mountain: ['mountain'],
  swamp: ['swamp'], underdark: ['underdark'], urban: ['urban'], waterborne: ['coastal', 'underwater'],
};

/** People who travel the wilds. Other "found anywhere" humanoids (spies, nobles, gladiators, archmages) stay in towns. */
const WILD_FOLK = ['Bandit', 'Bandit Captain', 'Berserker', 'Cultist', 'Cultist Fanatic', 'Druid', 'Knight', 'Priest', 'Priest Acolyte', 'Scout', 'Tough', 'Tough Boss', 'Warrior Infantry', 'Warrior Veteran'];
/** Tame animals and harmless folk: they turn up as peaceful meetings, not as threats. */
const NOT_A_THREAT = ['Camel', 'Cat', 'Commoner', 'Cow', 'Dolphin', 'Draft Horse', 'Mastiff', 'Mule', 'Noble', 'Ox', 'Pony', 'Riding Horse', 'Warhorse'];
/** Constructs and bound spirits that guard ruins and vaults rather than roam the land. */
const isGuardian = (c: EncounterCreature): boolean => /^(Clockwork|Animated|Eidolon|Shield Guardian)|Golem$/.test(c.name);
const isLegendary = (c: EncounterCreature): boolean => !!c.flags?.includes('L');
const canCrossWater = (c: EncounterCreature): boolean => /[sf]/.test(c.flags ?? '');

/**
 * How strongly a creature belongs in a terrain: 3 native, 1 a traveller or a rare legendary
 * creature, 0 not at all.
 */
export function habitat(c: EncounterCreature, t: TerrainType): number {
  if (NOT_A_THREAT.includes(c.name)) return 0;
  const native = c.env.some((e) => TERRAIN_ENV[t].includes(e));
  // At sea, only swimmers and fliers can reach the ship (plus pirates, below).
  if (native && t === 'waterborne' && !canCrossWater(c)) return 0;
  if (native && isGuardian(c)) return t === 'underdark' || t === 'urban' ? 1 : 0;
  // Legendary creatures rule a lair, and fiends and celestials are visitors from other planes: meeting one is rare.
  if (native) return isLegendary(c) || c.type === 'fiend' || c.type === 'celestial' ? 1 : 3;
  if (c.env.includes('any')) {
    if (/^Pirate/.test(c.name)) return t === 'waterborne' || t === 'coastal' ? 3 : t === 'urban' ? 1 : 0;
    if (c.type === 'humanoid') return t === 'urban' ? 3 : t !== 'waterborne' && WILD_FOLK.includes(c.name) ? 1 : 0;
    // Golems, liches and the like guard dungeons and towers rather than wander.
    return t === 'underdark' ? 1 : 0;
  }
  return 0;
}

const COUNT_EXPRS: Record<number, string[]> = {
  1: ['1'], 2: ['1d3', '1d2'], 3: ['1d3+1', '1d4', '1d3'], 4: ['1d4+2', '1d6+1', '1d3+1'], 5: ['2d4', '1d4+2'], 6: ['1d6+3', '1d4+2'],
  7: ['2d6', '1d6+3'], 8: ['2d6+1', '2d6'], 9: ['2d8', '2d6+1'], 10: ['3d6', '2d8'], 11: ['2d10', '3d6'], 12: ['3d6+2', '3d6'],
};

/** Highest number a count expression can roll. */
export function maxOf(expr: string): number {
  const m = expr.match(/^(?:(\d+)d(\d+))?([+-]\d+)?$|^(\d+)$/);
  if (!m) return 1;
  if (m[4]) return Number(m[4]);
  return (m[1] ? Number(m[1]) * Number(m[2]) : 0) + (m[3] ? Number(m[3]) : 0);
}

/** A dice expression whose average is close to n (never rolling above `cap`), so group sizes vary from roll to roll. */
export function countExpr(n: number, cap = 12): string {
  const k = Math.max(1, Math.min(12, Math.round(n)));
  // Packs (a cap of 12) can roll a few over; smaller bands never go over their cap.
  return COUNT_EXPRS[k].find((e) => cap >= 12 || maxOf(e) <= cap) ?? (k === 1 ? '1' : `1d${Math.min(k, cap)}`);
}

// ---------------------------------------------------------------- the table

export interface TableRow {
  from: number;
  to: number;
  kind: 'creature' | 'peaceful';
  text: string;
  site?: { name: string; theme: DungeonTheme };
  creature?: EncounterCreature;
  count?: string;
  /** A leader's band: who follows and how many. */
  followers?: { creature: EncounterCreature; count: string };
  /** Average group XP and the difficulty that comes out to. */
  xp?: number;
  difficulty?: Difficulty;
}

export interface EncounterTable {
  terrain: TerrainType;
  danger: Danger;
  party: Party;
  die: 100;
  rows: TableRow[];
}

/** Non-hostile meetings and discoveries, written for this app. */
const PEACEFUL: Record<TerrainType, (string | { text: string; site: NonNullable<TableRow['site']> })[]> = {
  arctic: ['A lone trapper hauling a sled of pelts, glad of company', 'An ice-locked campsite, long abandoned, with a few frozen supplies', 'A herd of caribou crossing the snowfield'],
  coastal: ['Fisherfolk mending nets, happy to trade news for coin', 'Wreckage washed ashore: planks, rope and a sealed cask', 'Smugglers who pretend to be fishing and want no trouble'],
  desert: ['A caravan resting at a well, wary but willing to trade', 'Sun-bleached bones of a great beast half buried in sand', 'A nomad scout who watches the party from a dune, then rides off'],
  forest: ['Woodcutters or charcoal burners at work', { text: 'A hunter’s shrine conceals a staircase under its altar', site: { name: 'The Hunter’s Shrine', theme: 'temple' } }, 'A deer and fawn that bolt at the first sound'],
  grassland: ['Herders moving cattle to new pasture', 'Pilgrims walking to a distant shrine', 'A burned-out wagon, picked clean, with tracks leading away'],
  hill: ['A shepherd and dogs on the slope above', { text: 'An old cairn marks a stone door into a burial mound', site: { name: 'The Old Cairn', theme: 'tomb' } }, 'Prospectors who claim the next hill as theirs'],
  mountain: ['A goat-herder’s hut with smoke from the chimney', 'A rockslide blocks the trail ahead', 'Climbers roped together, heading for the summit'],
  swamp: ['An old woman poling a flat-bottomed boat, selling eel and herbs', { text: 'A sunken shrine, its idol green with moss, has an opening below the steps', site: { name: 'The Sunken Shrine', theme: 'temple' } }, 'Will-o’-the-wisp lights far off over the water (just marsh gas this time)'],
  underdark: ['A deep gnome patrol that watches and does not approach', 'Glowing fungus fields humming with harmless insects', { text: 'An abandoned mining camp overlooks the entrance to a mine', site: { name: 'The Abandoned Mine', theme: 'mine' } }],
  urban: ['A street festival or procession blocks the way', 'A pickpocket brushes past (DC 15 Perception to notice)', 'A town crier announcing a bounty'],
  waterborne: ['A merchant ship that hails for news', 'A pod of dolphins racing the bow', 'Floating wreckage and a survivor clinging to a spar'],
};

/** Spawned parts and familiars that never wander on their own. */
const NEVER_WANDERS = ['Troll Limb'];

/** Leaders and the followers they bring along. */
export const FOLLOWERS: Record<string, string> = {
  'Bandit Captain': 'Bandit',
  'Bugbear Stalker': 'Bugbear Warrior',
  Ghast: 'Ghoul',
  // From other books, used when they are imported.
  Archpriest: 'Priest',
  'Bandit Crime Lord': 'Bandit',
  'Pirate Admiral': 'Pirate',
  'Berserker Commander': 'Berserker',
  'Bullywug Bog Sage': 'Bullywug Warrior',
  'Drow Elite Warrior of Lolth': 'Drow of Lolth',
  'Drow House Captain': 'Drow of Lolth',
  'Drow Matron Mother': 'Drow Elite Warrior of Lolth',
  'Drow Priestess of Lolth': 'Drow of Lolth',
  'Duergar Despot': 'Duergar Stone Guard',
  'Duergar Warlord': 'Duergar Stone Guard',
  'Firenewt Warlock of Imix': 'Firenewt Warrior',
  Flind: 'Gnoll Warrior',
  'Githyanki Knight': 'Githyanki Warrior',
  "Githyanki Kith'rak": 'Githyanki Warrior',
  'Githyanki Supreme Commander': 'Githyanki Knight',
  'Githzerai Zerth': 'Githzerai Monk',
  'Gnoll Fang of Yeenoghu': 'Gnoll Warrior',
  'Gnoll Pack Lord': 'Gnoll Warrior',
  'Goblin Hexer': 'Goblin Warrior',
  'Grung Elite Warrior': 'Grung',
  'Hobgoblin Warlord': 'Hobgoblin Warrior',
  'Kobold Dragonshield': 'Kobold Warrior',
  'Kobold Scale Sorcerer': 'Kobold Warrior',
  'Kuo-toa Archpriest': 'Kuo-toa',
  'Kuo-toa Monitor': 'Kuo-toa',
  'Kuo-toa Whip': 'Kuo-toa',
  'Sahuagin Baron': 'Sahuagin Warrior',
  'Sahuagin Priest': 'Sahuagin Warrior',
  'Scout Captain': 'Scout',
  'Vegepygmy Chief': 'Vegepygmy',
  'War Priest': 'Priest Acolyte',
  Warlord: 'Warrior Veteran',
  'Warrior Commander': 'Warrior Infantry',
  'Yuan-ti Abomination': 'Yuan-ti Broodguard',
  'Zhentilar Paladin of Bane': 'Zhentilar Soldier',
  'Cultist Fanatic': 'Cultist',
  'Goblin Boss': 'Goblin Warrior',
  'Guard Captain': 'Guard',
  'Hobgoblin Captain': 'Hobgoblin Warrior',
  'Pirate Captain': 'Pirate',
  Priest: 'Priest Acolyte',
  'Tough Boss': 'Tough',
  'Warrior Veteran': 'Warrior Infantry',
};

/** Creatures that live and hunt alone. */
const SOLITARY = [
  'Aboleth', 'Archmage', 'Behir', 'Bulette', 'Chimera', 'Cloaker', 'Couatl', 'Djinni', 'Dragon Turtle', 'Efreeti', 'Gelatinous Cube', 'Guardian Naga', 'Hydra', 'Invisible Stalker',
  'Kraken', 'Lamia', 'Medusa', 'Mummy Lord', 'Oni', 'Otyugh', 'Purple Worm', 'Rakshasa', 'Remorhaz', 'Roc', 'Shield Guardian', 'Solar', 'Sphinx of Lore', 'Sphinx of Valor',
  'Spirit Naga', 'Sphinx of Wonder', 'Tarrasque', 'Unicorn', 'Vampire', 'Werebear', 'Lich', 'Clay Golem', 'Stone Golem', 'Iron Golem', 'Flesh Golem', 'Assassin',
  // From other books, used when they are imported.
  'Alhoon', 'Angry Sorrowsworn', 'Banderhobb', 'Beast of Malar', 'Bodak', 'Boneclaw', 'Cadaver Collector', 'Catoblepas', 'Corpse Flower', 'Death Knight', 'Devourer', 'Dullahan',
  'Eidolon', 'Elder Brain', 'Elder Oblex', 'Flail Snail', 'Froghemoth', 'Gray Render', 'Gug', 'Ki-rin', 'Lonely Sorrowsworn', 'Loup Garou', 'Nabassu', 'Nagpa', 'Phoenix',
  'Retriever', 'Rusted Wyrm', 'Shoggoth', 'Skull Lord', 'Spore of Moander', 'Steel Predator', 'Werewyvern',
];
/** Named spellcasters and champions: met alone or as a pair, never as a crowd. */
const CASTER = /(Wizard|Warlock|Sorcerer|Druid|Archdruid|Archpriest|Bard|Champion|Blackguard|Gish|Necromancer|Illusionist|Conjurer|Evoker|Enchanter|Diviner|Abjurer|Transmuter|Archmage|Inquisitor)\b/;
/** Creatures met alone or as a mated pair. */
const PAIRS = ['Basilisk', 'Black Pudding', 'Doppelganger', 'Ettin', 'Giant Ape', 'Gorgon', 'Manticore', 'Mage', 'Spy', 'Gladiator', 'Treant', 'Tyrannosaurus Rex', 'Weretiger', 'Wyvern', 'Young Remorhaz'];

/** Other small bands: a druid circle, a coven, snakes that don't hunt in packs. */
const BAND_CAP: Record<string, number> = {
  Druid: 3, "Will-o'-Wisp": 3, Ghost: 2, Incubus: 1, Succubus: 1, Specter: 4, Shadow: 6, 'Priest Acolyte': 6, Scout: 4, Poltergeist: 3,
  'Black Bear': 3, 'Brown Bear': 3, 'Polar Bear': 3, Tiger: 1, Panther: 1, 'Saber-Toothed Tiger': 2, Lion: 6,
  'Venomous Snake': 3, 'Giant Venomous Snake': 3, 'Constrictor Snake': 2, 'Giant Constrictor Snake': 2,
};

/** Table rule: the most of one creature that roam together, so dragons and giants don't come in packs. */
export function maxGroup(c: EncounterCreature): number {
  if (FOLLOWERS[c.name]) return 1;
  if (BAND_CAP[c.name]) return BAND_CAP[c.name];
  if (c.type === 'humanoid' && /^Apprentice/.test(c.name)) return 4;
  if (c.type === 'humanoid' && CASTER.test(c.name)) return /Druid/.test(c.name) && !/Archdruid/.test(c.name) ? 3 : 2;
  if (/\bElite\b/.test(c.name)) return 4;
  if (SOLITARY.includes(c.name) || isLegendary(c) || FOLLOWERS[c.name]) return 1;
  if (PAIRS.includes(c.name)) return 2;
  if (c.type === 'dragon') return /Wyrmling/.test(c.name) ? 2 : 1;
  if (c.type === 'ooze') return 2;
  if (c.size === 'Gargantuan') return 1;
  if (c.size === 'Huge' || xpFor(c.cr) >= CR_XP['10']) return 2;
  // Veterans, spellcasters and stronger creatures travel in small bands.
  if (xpFor(c.cr) >= CR_XP['6']) return 2;
  if (/^Swarm/.test(c.name) || c.size === 'Large' || xpFor(c.cr) >= CR_XP['3']) return 4;
  if (['beast', 'humanoid', 'undead'].includes(c.type)) return 12;
  return 6;
}

const SIGNS: Record<string, string> = {
  beast: 'tracks, droppings or a half-eaten kill',
  monstrosity: 'deep claw marks, scattered bones and a rank smell',
  humanoid: 'a cold campfire, boot prints and discarded rubbish',
  undead: 'a disturbed grave, a cold spot and silent birds',
  dragon: 'scorched or melted ground and huge clawed prints',
  giant: 'enormous footprints and trees snapped off at head height',
  fiend: 'blackened, smoking footprints and a smell of sulphur',
  fey: 'a ring of mushrooms and flowers blooming out of season',
  aberration: 'strange slime, warped plants and a lingering headache',
  ooze: 'a glistening trail and stones etched smooth',
  plant: 'trampled undergrowth that has started growing back the wrong way',
  elemental: 'scorched, frozen or fused stone where no fire or frost should be',
  construct: 'deep, perfectly regular footprints',
  celestial: 'a feather of pure white and an unexplained sense of peace',
};
export const signsFor = (type: string): string => SIGNS[type.toLowerCase()] ?? 'strange marks and an eerie silence';

/** Builds a d100 random encounter table for a terrain, danger level and party, from the creatures given. */
export function buildTable(pool: EncounterCreature[], terrain: TerrainType, danger: Danger, party: Party, maxCreatures = 10): EncounterTable {
  const info = DANGER[danger];
  const target = budget(party, info.builtFor);
  const byName = new Map(pool.map((c) => [c.name, c]));
  const candidates = pool
    .map((c) => {
      const h = habitat(c, terrain);
      const xp = xpFor(c.cr);
      // CR 0 creatures are harmless critters, not encounters.
      // Named individuals (Strahd, a demon lord) belong to adventures, not to random tables.
      if (!h || !xp || c.cr === '0' || NEVER_WANDERS.includes(c.name) || c.flags?.includes('N')) return null;
      if (xp > target) return null;
      // Step the group down until its average roll stays within the budget.
      let n = Math.min(maxGroup(c), Math.floor(target / xp));
      while (n > 1 && avgOf(countExpr(n, maxGroup(c))) * xp > target) n--;
      // A leader brings followers to fill out the band.
      const fc = FOLLOWERS[c.name] ? byName.get(FOLLOWERS[c.name]) : undefined;
      const fxp = fc ? xpFor(fc.cr) : 0;
      // Followers who are officers themselves (priests under an archpriest, knights under a commander) come in fours at most.
      const fcap = fc ? (FOLLOWERS[fc.name] ? 4 : maxGroup(fc)) : 0;
      let fn = fc && fxp ? Math.min(fcap, Math.floor((target - xp) / fxp)) : 0;
      while (fn > 1 && xp + avgOf(countExpr(fn, fcap)) * fxp > target) fn--;
      const groupXp = avgOf(countExpr(n, maxGroup(c))) * xp + (fn > 0 ? avgOf(countExpr(fn, fcap)) * fxp : 0);
      const ratio = groupXp / target;
      const score = h / (1 + Math.abs(Math.log2(ratio)) + (n > 6 ? 0.5 : 0));
      // Groups well under the budget (filler at high levels) turn up less often.
      const trivial = groupXp < budget(party, 'low') * 0.5;
      const w = trivial ? h * 0.1 : h * Math.max(0.25, Math.min(1, ratio / 0.5));
      return { c, xp, n, h: w, score, ratio, trivial, followers: fc && fn > 0 ? { creature: fc, n: fn, cap: fcap } : undefined };
    })
    .filter((x): x is NonNullable<typeof x> => !!x);
  // The group should be a real threat at this danger level (about half the budget or more). When too few
  // creatures can manage that (high levels, small terrains), accept weaker groups rather than an empty table.
  let scored = candidates.filter((x) => x.ratio >= 0.5);
  if (scored.length < 6) scored = candidates.filter((x) => x.ratio >= 0.25);
  // Still thin: add at most three of the strongest weaker groups as rare filler.
  if (scored.length < 6) {
    const filler = candidates.filter((x) => x.ratio < 0.25).sort((a, b) => b.ratio - a.ratio || a.c.name.localeCompare(b.c.name));
    scored = [...scored, ...filler.slice(0, Math.min(3, Math.max(scored.length ? 2 : 6, 6 - scored.length)))];
  }
  scored.sort((a, b) => b.score - a.score || a.c.name.localeCompare(b.c.name));

  // Spread the picks over Challenge Ratings and creature types: take the best of each CR in turn.
  const buckets = new Map<string, typeof scored>();
  for (const s of scored) buckets.set(s.c.cr, [...(buckets.get(s.c.cr) ?? []), s]);
  const picked: typeof scored = [];
  const byType: Record<string, number> = {};
  for (let round = 0; picked.length < maxCreatures && round < 12; round++) {
    let took = false;
    for (const list of buckets.values()) {
      if (picked.length >= maxCreatures) break;
      const trivialPicked = picked.filter((p) => p.trivial).length;
      const i = list.findIndex((s) => (byType[s.c.type] ?? 0) < 3 && (!s.trivial || trivialPicked < 3));
      if (i < 0) continue;
      const [s] = list.splice(i, 1);
      byType[s.c.type] = (byType[s.c.type] ?? 0) + 1;
      picked.push(s);
      took = true;
    }
    if (!took) break;
  }
  picked.sort((a, b) => a.xp - b.xp || a.c.name.localeCompare(b.c.name));

  const peacefulTexts = PEACEFUL[terrain];
  // Signs of the most fitting creature foreshadow it.
  const signsOf = picked.length ? [...picked].sort((a, b) => b.score - a.score)[0].c : null;
  const entries: { weight: number; row: Omit<TableRow, 'from' | 'to'> }[] = [];
  const peacefulShare = picked.length ? info.peaceful : 1;
  const peaceRows = [...peacefulTexts.map((entry) => ({ kind: 'peaceful' as const, ...(typeof entry === 'string' ? { text: entry } : entry) })), ...(signsOf ? [{ kind: 'peaceful' as const, text: `Signs of ${plural(signsOf.name)}: ${signsFor(signsOf.type)}. They are near.` }] : [])];
  for (const r of peaceRows) entries.push({ weight: peacefulShare / peaceRows.length, row: r });
  // Native creatures turn up three times as often as travellers passing through.
  const totalWeight = picked.reduce((a, s) => a + s.h, 0) || 1;
  for (const s of picked) {
    const count = countExpr(s.n, maxGroup(s.c));
    const followers = s.followers ? { creature: s.followers.creature, count: countExpr(s.followers.n, s.followers.cap) } : undefined;
    const xp = Math.round(avgOf(count) * s.xp + (followers ? avgOf(followers.count) * xpFor(followers.creature.cr) : 0));
    const text = `${count} ${count === '1' ? s.c.name : plural(s.c.name)}${followers ? ` with ${followers.count} ${followers.count === '1' ? followers.creature.name : plural(followers.creature.name)}` : ''}`;
    entries.push({
      weight: ((1 - peacefulShare) * s.h) / totalWeight,
      row: { kind: 'creature', text, creature: s.c, count, followers, xp, difficulty: difficultyOf(xp, party) },
    });
  }
  // Creatures first (weakest to strongest), then the quiet results at the top of the die.
  entries.sort((a, b) => (a.row.kind === b.row.kind ? 0 : a.row.kind === 'creature' ? -1 : 1));
  const sizes = apportion(entries.map((e) => e.weight), 100);
  let at = 1;
  const rows: TableRow[] = [];
  entries.forEach((e, i) => {
    if (!sizes[i]) return;
    rows.push({ ...e.row, from: at, to: at + sizes[i] - 1 });
    at += sizes[i];
  });
  return { terrain, danger, party, die: 100, rows };
}

/** Splits `total` into whole parts proportional to the weights (largest remainder), each at least 1. */
export function apportion(weights: number[], total: number): number[] {
  if (!weights.length) return [];
  const sum = weights.reduce((a, b) => a + b, 0) || 1;
  const raw = weights.map((w) => (w / sum) * total);
  const out = raw.map((r) => Math.max(1, Math.floor(r)));
  let left = total - out.reduce((a, b) => a + b, 0);
  const order = raw.map((r, i) => ({ i, rem: r - Math.floor(r) })).sort((a, b) => b.rem - a.rem);
  for (let k = 0; left > 0; k++) {
    out[order[k % order.length].i] += 1;
    left--;
  }
  for (let k = 0; left < 0; k++) {
    const i = out.indexOf(Math.max(...out));
    out[i] -= 1;
    left++;
  }
  return out;
}

export function avgOf(expr: string): number {
  const m = expr.match(/^(?:(\d+)d(\d+))?([+-]\d+)?$|^(\d+)$/);
  if (!m) return 1;
  if (m[4]) return Number(m[4]);
  return (m[1] ? (Number(m[1]) * (Number(m[2]) + 1)) / 2 : 0) + (m[3] ? Number(m[3]) : 0);
}

/** "Wolf" → "Wolves", "Giant Spider" → "Giant Spiders". Simple English rules; good enough for monster names. */
export function plural(name: string): string {
  if (/ of /i.test(name)) {
    const [head, ...tail] = name.split(/ of /i);
    return `${plural(head)} of ${tail.join(' of ')}`;
  }
  if (/Infantry$/.test(name)) return name;
  if (/(man|Man)$/.test(name)) return name.replace(/an$/, 'en');
  if (/(Wolf|Elf|Dwarf)$/.test(name)) return name.replace(/f$/, 'ves');
  if (/(Mouse)$/.test(name)) return name.replace(/ouse$/, 'ice');
  if (/(Fish|Sheep|Deer|Elk|Merfolk|Lizardfolk|Kuo-toa|Drow|Sahuagin|Goliath|Aarakocra)$/.test(name)) return name;
  if (/(s|x|z|ch|sh)$/.test(name)) return `${name}es`;
  if (/[^aeiou]y$/.test(name)) return `${name.slice(0, -1)}ies`;
  return `${name}s`;
}

// ---------------------------------------------------------------- rolling an encounter

export type Attitude = 'Hostile' | 'Indifferent' | 'Friendly';

function attitudeThresholds(align: EncounterCreature['align']) {
  const [hostileUpTo, friendlyFrom] = align === 'E' ? [15, 21] : align === 'G' ? [3, 13] : align === 'U' ? [10, 20] : [7, 18];
  return { hostileUpTo, friendlyFrom };
}

/** Table rule: starting attitude from alignment, rolled on a d20 so even evil creatures can parley. */
export function rollAttitude(c: EncounterCreature, rng: Rng): { roll: number; attitude: Attitude } {
  const r = die(20, rng);
  const { hostileUpTo, friendlyFrom } = attitudeThresholds(c.align);
  return { roll: r, attitude: r <= hostileUpTo ? 'Hostile' : r >= friendlyFrom ? 'Friendly' : 'Indifferent' };
}

/** What the characters notice first, by creature type. Written for this app. */
const FIRST_SIGN: Record<string, { day: string; night: string }> = {
  aberration: { day: 'notices a wrongness in the air and a faint droning at the edge of thought', night: 'feels a pressure behind the eyes, as if something in the dark is thinking at them' },
  beast: { day: 'notices birds falling silent and fresh tracks crossing the path', night: 'hears something large moving just beyond the light, and catches the musk of an animal' },
  celestial: { day: 'notices a soft golden light where no sun should fall', night: 'notices a gentle radiance growing in the dark, and an unexpected calm' },
  construct: { day: 'hears grinding, rhythmic footsteps that never change pace', night: 'hears a metallic, measured tread approaching in the darkness' },
  dragon: { day: 'notices a vast shadow sweep across the ground and the smell of something burnt or acrid', night: 'feels a hot wind, and hears enormous wings beat somewhere above' },
  elemental: { day: 'notices the earth, air, fire or water around them stirring against nature', night: 'notices the dark lit by a flicker that is not fire, and the ground trembling' },
  fey: { day: 'hears distant laughter and music that seems to come from everywhere', night: 'notices tiny lights dancing at the edge of vision, and the smell of flowers out of season' },
  fiend: { day: 'notices a whiff of brimstone and the air turning hot and close', night: 'notices a sulphurous stink and red eyes gleaming in the dark' },
  giant: { day: 'feels heavy footfalls shaking the ground and hears rocks clattering downhill', night: 'feels the ground thud in a slow rhythm, each step closer' },
  humanoid: { day: 'hears voices, the clink of gear and the scuff of boots', night: 'notices a shielded lantern, low voices and someone trying to move quietly' },
  monstrosity: { day: 'hears an unnatural screech and notices claw marks gouged into the ground', night: 'hears a sound no natural animal makes, very close' },
  ooze: { day: 'notices an acrid smell and a glistening trail across the ground', night: 'hears a wet, slithering sound sliding over stone' },
  plant: { day: 'notices the vegetation shiver though there is no wind', night: 'hears leaves rustling and vines creaking, though the air is still' },
  undead: { day: 'feels a sudden chill and notices the smell of grave-earth', night: 'feels the warmth drain from the air as shambling shapes appear' },
};

export function firstSign(type: string, night: boolean): string {
  const s = FIRST_SIGN[type.toLowerCase()] ?? FIRST_SIGN.monstrosity;
  return night ? s.night : s.day;
}

export interface EncounterResult {
  roll: number;
  row: TableRow;
  /** Number of creatures actually rolled, total XP and difficulty. */
  count?: number;
  xp?: number;
  difficulty?: Difficulty;
  attitude?: { roll: number; attitude: Attitude };
  distanceFt: number;
  distanceExpr: string;
  /** How many followers came with a leader. */
  followerCount?: number;
  /** "1 Bandit Captain with 6 Bandits". */
  summary: string;
}

/** Rolls a d100 on a table, then the group size, starting attitude and distance (DMG Travel Terrain). */
export function rollOnTable(t: EncounterTable, rng: Rng, underwaterVisibilityFt?: number): EncounterResult | null {
  if (!t.rows.length) return null;
  const roll = die(100, rng);
  const row = t.rows.find((r) => roll >= r.from && roll <= r.to) ?? t.rows[t.rows.length - 1];
  const distanceExpr = underwaterVisibilityFt == null ? TERRAIN[t.terrain].encounterDistance : 'Underwater Encounter Distance';
  const m = distanceExpr.match(/^(\d+d\d+) × 10/);
  const distanceFt = underwaterVisibilityFt ?? (m ? (rollExpr(m[1], rng) ?? 1) * 10 : 60);
  if (row.kind === 'peaceful' || !row.creature || !row.count) return { roll, row, distanceFt, distanceExpr, summary: row.text };
  const count = Math.max(1, rollExpr(row.count, rng) ?? 1);
  const f = row.followers;
  const followerCount = f ? Math.max(1, rollExpr(f.count, rng) ?? 1) : undefined;
  const xp = count * xpFor(row.creature.cr) + (f && followerCount ? followerCount * xpFor(f.creature.cr) : 0);
  const name = (n: number, c: EncounterCreature) => `${n} ${n === 1 ? c.name : plural(c.name)}`;
  const summary = `${name(count, row.creature)}${f && followerCount ? ` with ${name(followerCount, f.creature)}` : ''}`;
  return { roll, row, count, xp, difficulty: difficultyOf(xp, t.party), attitude: rollAttitude(row.creature, rng), distanceFt, distanceExpr, followerCount, summary };
}

const WILDERNESS_OPENINGS = {
  ambush: { label: 'Ambush', detail: 'The creatures are lying in wait on a route they expect travelers to use.' },
  attackAbove: { label: 'Attack from Above', detail: 'Flying creatures swoop down toward the party.' },
  distant: { label: 'Distant Sighting', detail: 'Both groups spot each other across open ground or water.' },
  chance: { label: 'Found by Chance', detail: 'The groups cross paths while going about their own activities.' },
  pursuit: { label: 'Pursuit', detail: 'The creatures have been tracking the party and have drawn close enough to interact.' },
};

const OPEN_TERRAIN = new Set<TerrainType>(['arctic', 'coastal', 'desert', 'grassland', 'hill', 'waterborne']);

/** Set the scene for an outdoor creature encounter using its terrain, attitude and arrival distance. */
export function wildernessOpening(rng: Rng, options: {
  terrain: TerrainType;
  hostile: boolean;
  canFly: boolean;
  onRoute: boolean;
  roadsideTrap: boolean;
  clearSight: boolean;
  noticed: boolean;
  distanceFt: number;
}): { label: string; detail: string } {
  if (options.roadsideTrap) return WILDERNESS_OPENINGS.ambush;
  const eligible = [WILDERNESS_OPENINGS.chance];
  if (options.hostile && options.onRoute) eligible.push(WILDERNESS_OPENINGS.ambush);
  if (options.hostile && options.canFly) eligible.push(WILDERNESS_OPENINGS.attackAbove);
  if (options.noticed && options.clearSight && options.distanceFt >= 100 && OPEN_TERRAIN.has(options.terrain)) eligible.push(WILDERNESS_OPENINGS.distant);
  if (options.hostile && options.noticed) eligible.push(WILDERNESS_OPENINGS.pursuit);
  return eligible[die(eligible.length, rng) - 1];
}
