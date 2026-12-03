import { describe, expect, it } from 'vitest';
import { adventureSectionAlias, STATE_ACTIONS } from './AdventureStatesTab';

describe('Adventure States actions', () => {
  it('keeps state-specific panels in the appropriate state', () => {
    expect(STATE_ACTIONS.combat).toEqual(['combat']);
    expect(STATE_ACTIONS.dungeoneering).toContain('dungeon');
    expect(STATE_ACTIONS.travel).toContain('travel');
    expect(STATE_ACTIONS.nature).toContain('camp');
    expect(STATE_ACTIONS.town).toContain('downtime');
    expect(STATE_ACTIONS.town).not.toContain('dungeon');
    expect(STATE_ACTIONS.travel).not.toContain('money');
  });

  it('recognizes the former action tabs as section links', () => {
    expect(adventureSectionAlias('encounters')).toBe('encounters');
    expect(adventureSectionAlias('downtime')).toBe('downtime');
    expect(adventureSectionAlias('settings')).toBeUndefined();
  });
});
