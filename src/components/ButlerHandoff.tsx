import { useUnits } from './Measurements';
import { useState } from 'react';
import { DISPOSITIONS, FIGHT_OR_FLIGHT_DC, fightOrFlightText, openingPositionText, parseTacticalResult, type Disposition, type TacticalEncounter, type TacticalResult } from '../rules/butler';
import { dispatch, edit, useGame } from '../state/store';
import { absNow, applyTacticalResult, decideFightOrFlight, dismissTacticalEncounter, encounterAllyProblem, selectTacticalEncounter, setInfluencedEncounterAlly, tacticalResultProblem } from '../state/engine';
import { formatClock, formatDate } from '../rules/calendar';
import { Card, Select, Toggle } from './common';
import { butlerParticipantExclusions, queueButlerEncounter, setButlerParticipantSelection } from './butlerTransfer';

function download(text: string, name: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function ButlerHandoff() {
  const { measure, measureText } = useUnits();
  const s = useGame();
  const encounter = s.tacticalEncounter;
  const [text, setText] = useState('');
  const [snapshotId, setSnapshotId] = useState('');
  const [selection, setSelection] = useState<{ id: string; excluded: string[] }>();
  const snapshots = s.encounterHandoffs?.filter((entry) => !s.resolvedTacticalEncounters?.includes(entry.encounterId)) ?? [];
  const snapshot = snapshots.find((entry) => entry.encounterId === snapshotId) ?? snapshots[0];
  const excluded = selection?.id === encounter?.id ? selection?.excluded ?? [] : butlerParticipantExclusions(encounter?.id);
  const exported = encounter?.participants.filter((p) => !excluded.includes(p.id)) ?? [];
  const [notice, setNotice] = useState('');
  const [disposition, setDisposition] = useState<Disposition>();
  const [result, setResult] = useState<TacticalResult>();
  const currentResult = result?.encounterId === encounter?.id ? result : undefined;
  const json = encounter ? JSON.stringify({ ...encounter, participants: exported }, null, 2) : '';
  const preview = (input: string) => {
    setNotice('');
    setResult(undefined);
    try {
      const parsed = parseTacticalResult(input);
      const error = tacticalResultProblem(s, parsed);
      if (error) setNotice(error);
      else setResult(parsed);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : String(error));
    }
  };
  return (
    <Card title="Encounter Butler" className="span-2">
      <Toggle checked={!!s.pauseForButler} onChange={(enabled) => edit((d) => { d.pauseForButler = enabled; })}
        label="Pause travel, rests and time skips for creature encounters" />
      {!encounter ? (snapshot ? <>
        <Select label="Encounter" value={snapshot.encounterId} onChange={setSnapshotId} options={snapshots.map((entry) => ({
          value: entry.encounterId,
          label: `${entry.summary} · ${formatDate(s.calendar, s.startYear, Math.floor(entry.minute / 1440))} ${formatClock(entry.minute % 1440, s.settings.clockFormat)}`,
        }))} />
        <button onClick={() => {
          setSelection(undefined);
          setNotice('');
          dispatch((d, c) => selectTacticalEncounter(d, c, snapshot.encounterId));
        }}>Review recorded encounter</button>
      </> : <p className="small muted">Roll a creature encounter here to prepare a handoff.</p>) : <>
        <p><strong>{encounter.title}</strong> near {encounter.place}, {measure(encounter.distanceFt, 'ft')} away.</p>
        <details>
          <summary>Review encounter setup</summary>
          <p className="small">{measureText(encounter.context)}</p>
        </details>
        {encounter.attitude && <p className="small">Starting attitude: {encounter.attitude}. Decide whether to approach, parley, withdraw, or take the encounter into rounds.</p>}
        <FightOrFlightReview key={encounter.id} encounter={encounter} onResolve={(outcome) => {
          dispatch((d, c) => dismissTacticalEncounter(d, c, outcome));
          setNotice(outcome + '.');
        }} />
        <details>
          <summary>Review participants</summary>
          {encounter.participants.map((p) => <div className="form-row" key={p.id}>
            <Toggle checked={!excluded.includes(p.id)} label={p.name + (p.surprised ? ' (surprised)' : '') + (p.roadNetRestrained ? ' (restrained by net)' : '')}
              onChange={(included) => {
                const next = included ? excluded.filter((id) => id !== p.id) : [...excluded, p.id];
                setButlerParticipantSelection(encounter.id, next);
                setSelection({ id: encounter.id, excluded: next });
              }} />
            {p.openingPosition && <span className="small">{openingPositionText(p.openingPosition)}</span>}
            {p.fightsForParty !== undefined && <span className="small muted">{p.fightsForParty ? 'Combat ally' : 'Mount or companion only'}</span>}
            {p.side === 'encounter' && (p.influencedAlly || !encounterAllyProblem(s, encounter.id, p)) && <Toggle checked={!!p.influencedAlly} label={`${p.name} agreed to fight alongside the party`}
              onChange={(allied) => dispatch((d, c) => setInfluencedEncounterAlly(d, c, encounter.id, p.id, allied))} />}
          </div>)}
          <p className="small muted">Mark a creature of CR ½ or lower that agreed to fight in this encounter. If it joins the party as a regular ally, use the recruitment tools in Camp or Town &amp; Money.</p>
        </details>
        {!!s.tacticalRemainingMinutes && <p className="small">Paused with {s.tacticalRemainingMinutes} minutes left. Choose how to continue after the encounter.</p>}
        {encounter.at !== absNow(s) && <p className="small">The campaign clock has moved. Record this encounter’s outcome manually.</p>}
        <div className="btn-row">
          <button className="primary" disabled={!exported.length} onClick={() => {
            queueButlerEncounter(encounter.id, json);
            setNotice('Encounter ready for five minutes. Switch to the linked Owlbear scene, or click Receive from Life Manager in Butler’s D&D Life Manager panel.');
          }}>Send to Owlbear Rodeo</button>
          <button disabled={!exported.length} onClick={() => download(json, `encounter-${encounter.id}.json`)}>Download encounter</button>
          <button disabled={!exported.length} onClick={async () => {
            try { await navigator.clipboard.writeText(json); setNotice('Encounter copied.'); }
            catch { setNotice('Clipboard access is unavailable. Download the file instead.'); }
          }}>Copy encounter</button>
          <label className="small">Local outcome <select value={disposition ?? ''} onChange={(event) =>
            setDisposition((DISPOSITIONS.find((value) => value === event.target.value)))}>
            <option value="">Choose an outcome</option>
            {DISPOSITIONS.map((value) => <option key={value}>{value}</option>)}
          </select></label>
          <button onClick={() => {
            dispatch((d, c) => dismissTacticalEncounter(d, c, disposition));
            setDisposition(undefined);
            setNotice('Encounter closed locally.');
          }}>{disposition ? 'Record outcome locally' : 'Close locally'}</button>
        </div>
        <label className="small">Butler result file <input type="file" accept=".json,application/json" onChange={async (event) => {
          const file = event.currentTarget.files?.[0];
          if (!file) return;
          if (file.size > 1_000_000) { setNotice('The result file exceeds 1 MB.'); return; }
          try { const content = await file.text(); setText(content); preview(content); }
          catch { setNotice('Could not read the result file.'); }
        }} /></label>
        <textarea aria-label="Butler result JSON" placeholder="Or paste Butler’s result JSON" value={text}
          onChange={(event) => { setText(event.target.value); setResult(undefined); }} />
        <button onClick={() => preview(text)} disabled={!text.trim()}>Review result</button>
        {currentResult && <ButlerResultDetails result={currentResult} onApplied={() => {
          setResult(undefined);
          setText('');
          setNotice('Encounter result applied.');
        }} />}
      </>}
      {notice && <p role="status">{notice}</p>}
    </Card>
  );
}


export function IncomingButlerResult({ result, onDismiss }: { result: TacticalResult; onDismiss: () => void }) {
  return (
    <Card title="Encounter result from Owlbear">
      <ButlerResultDetails result={result} onApplied={onDismiss} />
      <button className="ghost" onClick={onDismiss}>Dismiss</button>
    </Card>
  );
}

function ButlerResultDetails({ result, onApplied }: { result: TacticalResult; onApplied: () => void }) {
  const s = useGame();
  const problem = tacticalResultProblem(s, result);
  return (
    <div>
      <p>{s.tacticalEncounter?.title} · {result.elapsedSeconds} seconds elapsed. {result.disposition}</p>
      <ul>{result.participants.map(({ id, vitals }) => {
        const participant = s.tacticalEncounter?.participants.find((member) => member.id === id);
        return <li key={id}>{participant?.name}: {participant?.vitals?.hp ?? '?'} → {vitals.hp}/{vitals.maxHp} HP, {vitals.tempHp} temporary HP,
          {' '}{vitals.status}. {vitals.conditions.map((condition) => condition.label || condition.key).join(', ')}
          {!participant?.vitals && ' Review this participant manually.'}</li>;
      })}</ul>
      {problem ? <p role="alert">{problem}</p> : <button className="primary" onClick={() => {
        dispatch((state, ctx) => applyTacticalResult(state, ctx, result));
        onApplied();
      }}>Apply result</button>}
    </div>
  );
}

function FightOrFlightReview({ encounter, onResolve }: { encounter: TacticalEncounter; onResolve: (outcome: Disposition) => void }) {
  const opponents = encounter.participants.filter((p) => p.side === 'encounter' && !p.influencedAlly);
  const [chosenLeader, setLeaderId] = useState('');
  const leaderId = opponents.find((p) => p.id === chosenLeader)?.id ?? opponents[0]?.id ?? '';
  const [modifier, setModifier] = useState('');
  const [dc, setDc] = useState(String(FIGHT_OR_FLIGHT_DC));
  const validDc = Number.isInteger(Number(dc)) && Number(dc) >= 1 && Number(dc) <= 99;
  const valid = modifier.trim() !== '' && Number.isInteger(Number(modifier)) && Math.abs(Number(modifier)) <= 99;
  const decision = encounter.fightOrFlight;
  const failed = decision?.kind === 'save' && decision.roll + decision.modifier < (decision.dc ?? FIGHT_OR_FLIGHT_DC);
  if (!opponents.length) return null;
  return <fieldset>
    <legend>Fight or Flight</legend>
    {decision ? <>
      <p role="status">{fightOrFlightText(decision)}</p>
      {failed && <div className="btn-row">
        <button onClick={() => onResolve('Creatures fled')}>Record flight</button>
        <button onClick={() => onResolve('Parleyed')}>Record parley</button>
      </div>}
      {failed && <p className="small">If the party pursues or talks break down, you can still send the encounter to Butler.</p>}
    </> : <>
      <p className="small">Use the save if the creatures are unsure about fighting. For a group, choose the leader and enter their Wisdom saving throw modifier.</p>
      <div className="form-row">
        <Select label={opponents.length > 1 ? 'Group leader' : 'Creature'} value={leaderId} options={opponents.map((p) => ({ value: p.id, label: p.name }))}
          onChange={(id) => { setLeaderId(id); setModifier(''); }} />
        <label>Wisdom save modifier <input type="number" min={-99} max={99} step={1} value={modifier}
          onChange={(event) => setModifier(event.target.value)} /></label>
        <label>DC <input type="number" min={1} max={99} step={1} value={dc}
          onChange={(event) => setDc(event.target.value)} /></label>
      </div>
      <div className="btn-row">
        <button disabled={!valid || !validDc} onClick={() => dispatch((d, c) => decideFightOrFlight(d, c, encounter.id,
          { kind: 'save', leaderId, modifier: Number(modifier), dc: Number(dc) }))}>Roll Wisdom save</button>
        <button onClick={() => dispatch((d, c) => decideFightOrFlight(d, c, encounter.id, { kind: 'committed' }))}>
          They are committed to fighting
        </button>
      </div>
    </>}
  </fieldset>;
}
