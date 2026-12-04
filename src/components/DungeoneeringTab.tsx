import type { HazardId } from '../rules/hazards';
import { DungeonMap } from './DungeonMap';
import { useState } from 'react';
import { DUNGEON_TRAPS, type DungeonTrap } from '../rules/dungeon';
import * as E from '../state/engine';
import { dispatch, useGame } from '../state/store';
import { Card, Num, Select } from './common';
import { ExploreCard, HazardCard } from './EffectsTab';
import { useUnits } from './Measurements';
import { goTo } from './nav';
import { DANGER } from '../rules/encounters';
import { TERRAIN } from '../rules/terrain';
import { TreasureCard } from './TreasureCard';

export function DungeoneeringTab() {
  const s = useGame();
  const [selected, setSelected] = useState('');
  const [trap, setTrap] = useState<DungeonTrap>('hiddenPit');
  const [hazard, setHazard] = useState<HazardId>('brownMold');
  const encounters = (s.encounterHandoffs ?? []).filter((e) => e.environment.activity === 'explore' && !e.dungeonRoom);
  const encounter = encounters.find((e) => e.encounterId === selected) ?? encounters[0];
  const hooks = (s.towns ?? []).flatMap((town) => (town.hooks ?? []).filter((hook) => hook.dungeonId === s.place.dungeonId && !hook.completed)
    .map((hook) => ({ town, hook })));
  return (
    <div className="grid">
      <DungeonMap onTrap={setTrap} onHazard={setHazard} />
      {!!hooks.length && <Card title="Linked settlement jobs">
        {hooks.map(({ town, hook }) => <div key={hook.id}>
          <p><b>{hook.issuer} · {town.name}</b> {hook.objective}</p>
          <button disabled={!!s.travel.destination || E.waitingForDeadline(s)} onClick={() => {
            dispatch((d, ctx) => E.startTravel(d, ctx, { kind: 'town', name: town.name }, hook.miles));
            goTo('travel');
          }}>Set out for {town.name}</button>
        </div>)}
      </Card>}
      <ExploreCard />
      <TrapCard trap={trap} setTrap={setTrap} />
      <HazardCard selection={{ id: hazard, onChange: setHazard }} />
      <Card title="Dungeon encounters">
        <p className="small">{TERRAIN[s.place.terrain].label} terrain · {DANGER[s.place.danger].label} danger. <button className="link" onClick={() => goTo('encounters')}>Review encounter tables and danger</button></p>
        <div className="btn-row">
          <button disabled={!!s.tacticalEncounter} onClick={() => dispatch((st, ctx) => E.checkForEncounter(st, ctx, 'explore'))}>Check for an encounter</button>
          <button disabled={!!s.tacticalEncounter} onClick={() => dispatch((st, ctx) => E.rollRandomEncounter(st, ctx, 'explore'))}>Roll an encounter</button>
        </div>
        {encounter && <>
          <p className="small">If the encounter has a hoard, select it here to roll and award the loot.</p>
          <Select label="Encounter for loot" value={encounter.encounterId} onChange={setSelected} options={encounters.map((e) => ({
            value: e.encounterId, label: `${e.summary} · ${e.environment.place}${e.dungeonHoard?.claimed ? ' (loot claimed)' : e.dungeonHoard ? ' (hoard ready)' : ''}`,
          }))} />
        </>}
      </Card>
      {encounter && <TreasureCard key={encounter.encounterId} encounter={encounter} />}
    </div>
  );
}

function TrapCard({ trap, setTrap }: { trap: DungeonTrap; setTrap: (value: DungeonTrap) => void }) {
  const s = useGame();
  const { measureText } = useUnits();
  const [target, setTarget] = useState('');
  const [detect, setDetect] = useState(0);
  const [disarm, setDisarm] = useState(0);
  const [save, setSave] = useState(0);
  const entries = s.characters.filter(E.alive);
  const targetId = entries.find((c) => c.id === target)?.id ?? entries[0]?.id ?? '';
  const rule = DUNGEON_TRAPS[trap];
  const run = (action: 'detect' | 'disarm' | 'trigger') => dispatch((st, ctx) => E.resolveDungeonTrap(st, ctx, targetId, trap, action, action === 'disarm' ? disarm : detect, save));
  return (
    <Card title="Dungeon traps">
      <div className="form-row">
        <Select label="Trap" value={trap} onChange={setTrap} options={(Object.keys(DUNGEON_TRAPS) as DungeonTrap[]).map((id) => ({ value: id, label: DUNGEON_TRAPS[id].name }))} />
        <Select label="Character" value={targetId} onChange={setTarget} options={entries.map((c) => ({ value: c.id, label: c.name }))} />
      </div>
      <p className="small">{measureText(rule.trigger)} {measureText(rule.disarm)}</p>
      <div className="form-row">
        <Num label={`${rule.skill} bonus`} value={detect} onChange={setDetect} />
        <button disabled={!targetId} onClick={() => run('detect')}>Detect (DC {rule.dc})</button>
      </div>
      {trap === 'poisonedNeedle' && <div className="form-row">
        <Num label="Dexterity (Sleight of Hand) bonus" value={disarm} onChange={setDisarm} />
        <button disabled={!targetId} onClick={() => run('disarm')}>Disarm detected needle</button>
      </div>}
      <div className="form-row">
        {trap !== 'hiddenPit' && <Num label={trap === 'poisonedNeedle' ? 'Constitution save bonus' : 'Dexterity save bonus'} value={save} onChange={setSave} />}
        <button disabled={!targetId} onClick={() => run('trigger')}>Resolve trigger</button>
      </div>
      <p className="small muted">These are the level 1–4 examples from the 2024 DMG. The DM decides when a trap is found, bypassed, or triggered.</p>
    </Card>
  );
}
