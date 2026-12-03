import { describe, expect, it } from 'vitest';
import { generateDungeon } from '../rules/dungeonGenerator';
import { createDefaultState } from './defaults';
import { absNow, createDungeon, exploreDungeonRoom, setCampaignCalendar, setCampaignSetting } from './engine';

const ctx = { rng: () => 0.6 };

describe('dungeon generation', () => {
  it('creates connected, non-overlapping rooms and reachable entrances and objective', () => {
    for (const rng of [() => 0, () => 0.4, () => 0.999]) {
      const dungeon = generateDungeon(rng, 'd', 'The Vault', 'vault', 20, () => '1 Skeleton');
      expect(dungeon.rooms).toHaveLength(20);
      expect(new Set(dungeon.rooms.map(({ x, y }) => `${x},${y}`)).size).toBe(20);
      const connected = new Set([1]);
      for (const link of dungeon.links) {
        expect(connected.has(link.from)).toBe(true);
        connected.add(link.to);
      }
      expect(connected.size).toBe(20);
      expect(dungeon.entrances).toHaveLength(2);
      expect(dungeon.goal).toBeGreaterThan(1);
    }
  });

  it('saves the dungeon and advances one exploration turn when exploring a room', () => {
    let state = createDefaultState(ctx.rng);
    const before = absNow(state);
    state = createDungeon(state, ctx, 'Sunken Archive', 'arcane', 8);
    expect(absNow(state)).toBe(before);
    const saved = state.dungeons![0];
    state = exploreDungeonRoom(state, ctx, saved.id, 2);
    expect(absNow(state)).toBe(before + 10);
    expect(state.dungeons![0].rooms[1].visited).toBe(true);
    state = setCampaignSetting(state, ctx, 'forgotten-realms');
    expect(state.setting).toBe('forgotten-realms');
    expect(state.calendar.id).toBe('harptos');
    expect(absNow(state)).toBe(before + 10);
    expect(state.dungeons![0].name).toBe('Sunken Archive');
    state = setCampaignCalendar(state, ctx, 'gregorian');
    expect(state.setting).toBe('forgotten-realms');
    expect(state.calendar.id).toBe('gregorian');
  });
});
