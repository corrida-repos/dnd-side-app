import { ADVENTURE_STATES, adventureStateOf } from '../state/adventureState';
import { resumeTravel, setAdventureState } from '../state/engine';
import { dispatch, useGame } from '../state/store';
import type { AdventureState, Character } from '../state/types';
import { Card, Select } from './common';
import { focusOn } from './focus';
import { goTo } from './nav';

const options = (Object.keys(ADVENTURE_STATES) as AdventureState[]).map((value) => ({
  value,
  label: ADVENTURE_STATES[value],
}));

export function AdventureStateCard({ character }: { character?: Character }) {
  const s = useGame();
  const active = adventureStateOf(s, character);
  const partyState = adventureStateOf(s);
  const selected = (character ?? s).adventureState;
  const value = selected && Object.hasOwn(ADVENTURE_STATES, selected) ? selected : 'auto';
  const open = (tab: string) => (character && ['party', 'gear', 'morning', 'todos'].includes(tab) ? focusOn(character.id, tab) : goTo(tab));
  return (
    <Card title={character ? 'Adventure state' : 'Party adventure state'}>
      <Select<AdventureState | 'auto'>
        label={character ? `Adventure state for ${character.name}` : s.tacticalEncounter ? 'Party state after the encounter' : 'Current state'}
        value={value}
        options={[{ value: 'auto', label: character ? 'Follow party' : 'Follow location and encounter' }, ...options]}
        onChange={(next) => dispatch((st, ctx) => setAdventureState(st, ctx, next === 'auto' ? undefined : next, character?.id), 'the adventure state change')}
      />
      <h3>{ADVENTURE_STATES[active]}</h3>
      {!character && !s.tacticalEncounter && s.travel.destination && active !== 'travel' &&
        <button className="small" onClick={() => dispatch(resumeTravel)}>Resume trip to {s.travel.destination.name}</button>}
      {character && <button className="small" onClick={() => open('adventure')}>Open Adventure States</button>}
      {!character && s.characters.some((c) => adventureStateOf(s, c) !== partyState) && (
        <ul className="plain small">
          {s.characters.filter((c) => adventureStateOf(s, c) !== partyState).map((c) => (
            <li key={c.id}>
              <button className="ghost small" onClick={() => focusOn(c.id)}>{c.name} · {ADVENTURE_STATES[adventureStateOf(s, c)]}</button>
            </li>
          ))}
        </ul>
      )}
      <h3>Any state</h3>
      <div className="btn-row tight">
        <button className="ghost small" onClick={() => open('gear')}>HP &amp; inventory</button>
        <button className="ghost small" onClick={() => open('morning')}>Spells &amp; tasks</button>
        <button className="ghost small" onClick={() => open('todos')}>Checklists</button>
        <button className="ghost small" onClick={() => open('effects')}>Effects &amp; ailments</button>
        {!character && <button className="ghost small" onClick={() => open('party')}>Character states</button>}
      </div>
    </Card>
  );
}
