import type { AdventureState, Character, State } from './types';

export const ADVENTURE_STATES = {
  travel: 'Travel',
  combat: 'Combat',
  dungeoneering: 'Dungeoneering',
  nature: 'Stationary in nature',
  town: 'Stationary in town',
} satisfies Record<AdventureState, string>;

export function adventureStateOf(s: State, c?: Character): AdventureState {
  if (c?.adventureState && Object.hasOwn(ADVENTURE_STATES, c.adventureState)) return c.adventureState;
  if (s.tacticalEncounter) return 'combat';
  if (s.adventureState && Object.hasOwn(ADVENTURE_STATES, s.adventureState)) return s.adventureState;
  return s.place.settlement ? 'town' : 'nature';
}
