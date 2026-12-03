import { describe, expect, it } from 'vitest';
import { adventureStateOf } from './adventureState';
import { createDefaultState, newCharacter } from './defaults';
import { setAdventureState } from './engine';
import type { TacticalEncounter } from '../rules/butler';

const ctx = { rng: () => 0.5 };

describe('adventure state', () => {
  it('derives a state for older saves from their location', () => {
    const s = createDefaultState(ctx.rng);
    s.place.settlement = false;
    expect(adventureStateOf(s)).toBe('nature');
    s.place.settlement = true;
    expect(adventureStateOf(s)).toBe('town');
  });

  it('allows a character to leave and rejoin the party view without moving the clock or location', () => {
    const s = createDefaultState(ctx.rng);
    const c = newCharacter();
    s.characters.push(c);
    let next = setAdventureState(s, ctx, 'travel');
    expect(adventureStateOf(next, c)).toBe('travel');

    next = setAdventureState(next, ctx, 'town', c.id);
    expect(adventureStateOf(next, next.characters.at(-1))).toBe('town');
    expect(adventureStateOf(next)).toBe('travel');
    expect(next.minutes).toBe(s.minutes);
    expect(next.dayIndex).toBe(s.dayIndex);
    expect(next.place).toEqual(s.place);

    next = setAdventureState(next, ctx, undefined, c.id);
    expect(adventureStateOf(next, next.characters.at(-1))).toBe('travel');
  });

  it('shows combat during a handoff and resumes the previous party state when the handoff ends', () => {
    const s = setAdventureState(createDefaultState(ctx.rng), ctx, 'dungeoneering');
    const away = newCharacter({ adventureState: 'town' });
    s.tacticalEncounter = {} as TacticalEncounter;
    expect(adventureStateOf(s)).toBe('combat');
    expect(adventureStateOf(s, away)).toBe('town');
    delete s.tacticalEncounter;
    expect(adventureStateOf(s)).toBe('dungeoneering');
  });
});
