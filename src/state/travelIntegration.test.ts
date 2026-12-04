import { describe, expect, it } from 'vitest';
import { DANGER } from '../rules/encounters';
import { adventureStateOf } from './adventureState';
import { createDefaultState, newCharacter } from './defaults';
import * as E from './engine';

const ctx = { rng: () => 0.6 };
const walk: E.TravelOpts = { hours: 8, pace: 'normal', difficult: false, navigatorId: null, foragerIds: [] };

function fresh() {
  const s = createDefaultState(() => 0);
  s.settings.encounters = false;
  s.settings.sleepDeprivation = false;
  s.settings.fallbackNavigator = false;
  s.settings.nightTravelSlow = false;
  s.place.name = 'Millford';
  s.place.terrain = 'grassland';
  s.place.onRoute = true;
  s.minutes = 7 * 60 + 1;
  s.characters = [newCharacter({ name: 'Ranger', needsFood: false, needsWater: false, tasks: [] })];
  return s;
}

describe('destination travel', () => {
  it('stops at the destination in a partial hour and opens the saved settlement', () => {
    let s = E.rollTown(fresh(), ctx, 'village', false);
    const inn = s.towns![0].buildings.find((b) => b.type === 'inn');
    s.place.name = 'The road';
    const before = E.absNow(s);
    s = E.startTravel(s, ctx, { kind: 'town', name: 'Millford' }, 4.5);
    s = E.travel(s, ctx, walk);
    expect(E.absNow(s) - before).toBe(90);
    expect(s.travel.milesToday).toBe(4.5);
    expect(s.travel.destination).toBeUndefined();
    expect(adventureStateOf(s)).toBe('town');
    expect(E.townProviders(s, ['inn'])).toContainEqual(inn);
  });

  it('pauses on a wilderness find and resumes the same route after exploring', () => {
    let s = fresh();
    s.settings.encounters = true;
    s.place.terrain = 'forest';
    s = E.startTravel(s, ctx, { kind: 'outdoors', name: 'The ford' }, 9);
    const site = E.encounterTable(s).rows.find((row) => row.site)!;
    s.encounterClock = DANGER[s.place.danger].travelHours * 60 - 15;
    const rolls = [0.999, (site.from - 0.5) / 100];
    const before = E.absNow(s);
    s = E.travel(s, { rng: () => rolls.shift() ?? 0.6 }, walk);
    expect(E.absNow(s) - before).toBe(15);
    expect(s.travel.destination).toMatchObject({ remainingMiles: 8.25, discovery: site.site });
    s = E.decideTravelDiscovery(s, ctx, true);
    expect(adventureStateOf(s)).toBe('dungeoneering');
    expect(s.dungeons![0].id).toBe(s.place.dungeonId);
    expect(s.travel.destination?.remainingMiles).toBe(8.25);
    s = E.resumeTravel(s, ctx);
    expect(adventureStateOf(s)).toBe('travel');
    expect(s.place.terrain).toBe('forest');
    s.settings.encounters = false;
    s = E.travel(s, ctx, walk);
    expect(adventureStateOf(s)).toBe('nature');
    expect(s.place.name).toBe('The ford');
  });

  it('does not count off-course miles or lose distance while stopped for camp', () => {
    let s = E.startTravel(fresh(), ctx, { kind: 'outdoors', name: 'The ford' }, 9);
    s.travel.lost = true;
    s = E.travel(s, ctx, { ...walk, hours: 1 });
    expect(s.travel.destination?.remainingMiles).toBe(9);
    expect(s.travel.milesOffCourse).toBe(3);
    s = E.setAdventureState(s, ctx, 'nature');
    const before = E.absNow(s);
    expect(E.absNow(E.travel(s, ctx, walk))).toBe(before);
    s = E.resumeTravel(E.foundTheWay(s, ctx), ctx);
    expect(E.travel(s, ctx, walk).place.name).toBe('The ford');
  });

  it('banks only the distance sailed before a creature encounter', () => {
    let s = fresh();
    s.settings.encounters = true;
    s.pauseForButler = true;
    s.place.terrain = 'waterborne';
    s.weather.wind = 'light';
    s = E.createStash(s, ctx, 'Sea Wolf', 'vehicle', '', 200000, 2);
    s = E.startTravel(s, ctx, { kind: 'outdoors', name: 'The island' }, 4);
    s.encounterClock = DANGER[s.place.danger].travelHours * 60 - 15;
    const before = E.absNow(s);
    const rolls = [0.999, 0];
    const voyage = { ...walk, vesselId: s.stashes[0].id };
    s = E.travel(s, { rng: () => rolls.shift() ?? 0.6 }, voyage);
    expect(s.tacticalEncounter?.activity).toBe('travel');
    expect(E.absNow(s) - before).toBe(15);
    expect(s.travel.destination?.remainingMiles).toBe(3.5);
    s = E.dismissTacticalEncounter(s, ctx, 'Avoided combat');
    s.settings.encounters = false;
    s = E.travel(s, ctx, voyage);
    expect(E.absNow(s) - before).toBe(120);
    expect(s.travel.milesToday).toBe(4);
    expect(s.place.name).toBe('The island');
  });
});

it('keeps a room encounter and a one-time loot claim tied to the same dungeon room', () => {
  const stock = { rng: () => 0.1 };
  let s = E.createDungeon(fresh(), stock, 'The Cellar', 'tomb', 5);
  const dungeon = s.dungeons![0];
  const room = dungeon.rooms.find((entry) => entry.stockedEncounter && entry.treasure === 'Hoard')!;
  expect(room).toBeDefined();
  s = E.startTravel(s, ctx, { kind: 'dungeon', dungeonId: dungeon.id }, 3);
  s = E.travel(s, ctx, walk);
  s = E.exploreDungeonRoom(s, ctx, dungeon.id, room.id);
  s = E.openDungeonRoomEncounter(s, ctx, dungeon.id, room.id);
  expect(s.tacticalEncounter?.participants.find((entry) => entry.side === 'encounter')?.creatureName).toBe(room.stockedEncounter!.row.creature!.name);
  expect(s.encounterHandoffs![0].dungeonRoom).toEqual({ dungeonId: dungeon.id, roomId: room.id });
  s = E.dismissTacticalEncounter(s, ctx, 'Creatures defeated');
  expect(E.openDungeonRoomEncounter(s, ctx, dungeon.id, room.id).tacticalEncounter).toBeUndefined();
  s = E.rollDungeonRoomTreasure(s, ctx, dungeon.id, room.id, { kind: 'hoard', cr: 0, theme: 'Arcana', rarity: 'common', monetary: 'coins', unitValue: 0 });
  const holder = `c:${s.characters[0].id}` as const;
  s = E.claimDungeonRoomTreasure(s, ctx, dungeon.id, room.id, holder);
  expect(s.dungeons![0].rooms.find((entry) => entry.id === room.id)?.loot).toEqual({ claimed: true });
  expect(E.claimDungeonRoomTreasure(s, ctx, dungeon.id, room.id, holder).characters[0].purse).toEqual(s.characters[0].purse);
});

it('links a local job, a dungeon and a return reward with one deadline', () => {
  let s = E.rollTown(fresh(), ctx, 'village', false);
  s = E.createDungeon(s, ctx, 'The Cellar', 'tomb', 4);
  const dungeon = s.dungeons![0];
  const town = s.towns![0];
  s = E.addTownHook(s, ctx, town.name, { issuer: town.ruler!.name, objective: 'Clear the cellar', dungeonId: dungeon.id, miles: 3, rewardGp: 20 }, 2);
  const hook = s.towns![0].hooks![0];
  s = E.travel(E.startTravel(s, ctx, { kind: 'dungeon', dungeonId: dungeon.id }, hook.miles), ctx, walk);
  expect(s.place.dungeonId).toBe(dungeon.id);
  expect(E.completeTownHook(s, ctx, town.name, hook.id).towns![0].hooks![0].completed).toBeUndefined();
  s = E.travel(E.startTravel(s, ctx, { kind: 'town', name: town.name }, hook.miles), ctx, walk);
  const before = s.characters[0].gp;
  s = E.completeTownHook(s, ctx, town.name, hook.id);
  expect(s.characters[0].gp).toBe(before + 20);
  expect(E.campaignDeadlines(s)).toHaveLength(0);
  expect(E.completeTownHook(s, ctx, town.name, hook.id).characters[0].gp).toBe(before + 20);
});

it('links a franchise branch to a working town provider and lets a rival target its ledger', () => {
  let s = E.rollTown(fresh(), ctx, 'village', false);
  const town = s.towns![0];
  const inn = town.buildings.find((b) => b.type === 'inn')!;
  s = E.addBusiness(s, ctx, 'The Lantern', s.characters[0].id, 2);
  const business = s.businesses[0];
  s = E.startFranchise(s, ctx, business.id, 1, 120);
  s.businesses[0].franchise!.sites.push({ id: 'branch', name: 'Riverside', gp: 120 });
  s = E.linkTownBusiness(s, ctx, town.name, inn.id, business.id, 'branch');
  expect(E.townProviders(s, ['inn']).find((b) => b.id === inn.id)?.business).toEqual({ id: business.id, branchId: 'branch' });
  s = E.addRival(s, ctx, 'Mara', 'A competitor', 'trade');
  s = E.recordRivalMove(s, ctx, s.rivals[0].id, 'Undercut the inn', 'background', '', inn.id, true);
  expect(s.businesses).toHaveLength(1);
  expect(s.businesses[0].sabotaged).toBe(true);
  expect(s.rivals[0].moves![0].text).toContain(inn.name);
});
