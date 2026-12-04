import { useState } from 'react';
import { RIVAL_IDEAS, RIVAL_PROMPTS, RIVAL_SCOPES, type RivalMoveMode, type RivalScope } from '../rules/rivals';
import { addRival, recordRivalMove, townBusinessSites } from '../state/engine';
import { dispatch, edit, useGame } from '../state/store';
import type { Rival } from '../state/types';
import { campaignTime } from './CampaignDeadlines';
import { Card, Pill, Rule, Select, Text, Toggle } from './common';
import { NpcProfile } from './NpcProfile';

const SCOPES = (Object.keys(RIVAL_SCOPES) as RivalScope[]).map((value) => ({ value, label: RIVAL_SCOPES[value] }));

export function RivalsCard() {
  const s = useGame();
  const [name, setName] = useState('');
  const [idea, setIdea] = useState('');
  const [scope, setScope] = useState<RivalScope>('personal');
  return (
    <Card title="Rivals">
      {s.rivalMoveDue && s.rivals.some((r) => r.active) && <p className="warn-text">Downtime has ended. Choose a rival and bring one of their plans into play.</p>}
      <ul className="plain">{s.rivals.map((rival) => <RivalCard key={rival.id} rival={rival} />)}</ul>
      <form className="form-row" onSubmit={(event) => {
        event.preventDefault();
        dispatch((st, ctx) => addRival(st, ctx, name.trim(), idea, scope));
        setName('');
      }}>
        <Text label="Name" value={name} onChange={setName} placeholder="e.g. Magistrate Orvane" />
        <Select label="Scope" value={scope} onChange={setScope} options={SCOPES} />
        <Select label="Who they are" value={idea} onChange={setIdea} options={[{ value: '', label: 'Roll one' }, ...RIVAL_IDEAS.map((value) => ({ value, label: value }))]} />
        <button type="submit">Add rival</button>
      </form>
      <Rule><a href="https://5e.tools/book.html#xge,2,rivals,0" target="_blank" rel="noreferrer">Xanathar’s Guide to Everything, Rivals</a> recommends giving each rival a goal, assets, and a few possible actions. After one or more workweeks, choose a move and decide whether the party sees it unfold or learns about the result later.</Rule>
    </Card>
  );
}

function RivalCard({ rival }: { rival: Rival }) {
  const s = useGame();
  const [text, setText] = useState('');
  const [mode, setMode] = useState<RivalMoveMode>('background');
  const [outcome, setOutcome] = useState('');
  const [buildingId, setBuildingId] = useState('');
  const [sabotage, setSabotage] = useState(false);
  const sites = townBusinessSites(s);
  const targeted = sites.find((site) => site.building.id === buildingId);
  const scope = rival.scope ?? 'personal';
  const actions = (rival.plans.some((p) => p.trim()) ? rival.plans : RIVAL_PROMPTS[scope]).filter((p) => p.trim());
  const set = (patch: Partial<Rival>) => edit((d) => {
    const current = d.rivals.find((entry) => entry.id === rival.id);
    if (current) Object.assign(current, patch);
  });
  return (
    <li className="facility">
      <div className="armor-row">
        <div><b>{rival.name}</b> <Pill tone={rival.active && scope === 'campaign' ? 'warn' : 'muted'}>{RIVAL_SCOPES[scope]}</Pill> {!rival.active && <Pill tone="good">Resolved</Pill>}</div>
        <button className="ghost small" onClick={() => set({ active: !rival.active })}>{rival.active ? 'Mark resolved' : 'Reactivate'}</button>
      </div>
      <p className="small muted">{rival.idea}</p>
      <NpcProfile profile={rival} />
      <div className="form-row">
        <Select label="Scope" value={scope} onChange={(value) => set({ scope: value })} options={SCOPES} />
        <Text label="Connection to the party" value={rival.connection ?? ''} onChange={(connection) => set({ connection })} />
        <Text label="Goal" value={rival.goal} onChange={(goal) => set({ goal })} />
        <Text label="Assets" value={rival.assets} onChange={(assets) => set({ assets })} />
        <Text label="How the conflict could end" value={rival.resolution ?? ''} onChange={(resolution) => set({ resolution })} />
      </div>
      <label className="field">
        <span className="field-label">Possible actions and contingencies (one per line)</span>
        <textarea rows={3} value={rival.plans.join('\n')} onChange={(event) => set({ plans: event.target.value.split('\n') })} />
      </label>
      {rival.active && <details>
        <summary>Bring a plan into play</summary>
        <form onSubmit={(event) => {
          event.preventDefault();
          dispatch((st, ctx) => recordRivalMove(st, ctx, rival.id, text, mode, outcome, targeted?.building.id, sabotage));
          setText('');
          setOutcome('');
          setBuildingId('');
          setSabotage(false);
        }}>
          <div className="form-row">
            <Select label="Use a plan or suggested move" value={actions.includes(text) ? text : ''} onChange={setText} options={[{ value: '', label: 'Write a move' }, ...[...new Set(actions)].map((value) => ({ value, label: value }))]} />
            <Text label="What happens" value={text} onChange={setText} wide />
            <Select label="How it appears" value={mode} onChange={setMode} options={[{ value: 'background', label: 'Background event' }, { value: 'scene', label: 'Direct scene' }]} />
            <Text label="Outcome or fallout (optional)" value={outcome} onChange={setOutcome} wide />
            {!!sites.length && <Select label="Target business (optional)" value={targeted?.building.id ?? ''} onChange={(id) => { setBuildingId(id); setSabotage(false); }}
              options={[{ value: '', label: 'Choose a location' }, ...sites.map(({ town, building, business }) => ({
                value: building.id, label: `${building.name} · ${town.name} (${business.name})`,
              }))]} />}
            {targeted && <Toggle label="Apply sabotage (−10 on the next operating roll)" checked={sabotage} onChange={setSabotage} />}
            <button type="submit" disabled={!text.trim()}>Record rival’s move</button>
          </div>
        </form>
      </details>}
      {!!rival.moves?.length && <details>
        <summary>Recorded moves ({rival.moves.length})</summary>
        <ul>{rival.moves.map((move, index) => <li key={`${move.at}-${index}`}>{campaignTime(s, move.at)} · {move.mode === 'scene' ? 'Direct scene' : 'Background event'} · {move.text}{move.outcome && <p>{move.outcome}</p>}</li>)}</ul>
      </details>}
    </li>
  );
}
