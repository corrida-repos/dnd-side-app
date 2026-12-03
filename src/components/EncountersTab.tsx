import { formatClockText } from '../rules/calendar';
import { useUnits } from './Measurements';
import { NOISE, UNDERWATER_DISTANCE, type Noise, type UnderwaterVisibility } from '../rules/exploration';
import { useState } from 'react';
import { useGame, dispatch, edit } from '../state/store';
import * as E from '../state/engine';
import { BOOK_POOL, BOOKS, checkChance, checkModifiers, naturalNeeded, DANGER, DANGERS, DIFFICULTY_LABEL, encounterIntervalMinutes, encounterRisk, nextEncounterMinutes, type CheckConditions, type Danger, type Difficulty } from '../rules/encounters';
import { TERRAIN, type TerrainType } from '../rules/terrain';
import { formatDuration } from '../rules/calendar';
import { Card, Pill, Rule, Select, Toggle } from './common';
import { senseText } from './senseView';
import { BookAdvice } from './SettingsTab';
import { WaysAround } from './WaysAround';
import { TreasureCard } from './TreasureCard';

type Act = CheckConditions['activity'];
const DIFF_TONE: Record<Difficulty, 'muted' | 'good' | 'info' | 'warn' | 'bad'> = { trivial: 'muted', low: 'good', moderate: 'info', high: 'warn', beyond: 'bad' };
const pct = (n: number) => `${Math.round(n * 100)}%`;

export function EncountersTab({ activity }: { activity: Act }) {
  return (
    <div className="grid">
      <DangerCard />
      <ConditionsCard act={activity} />
      <WhenCard />
      <TableCard act={activity} />
      <EncounterDistanceCard />
      <RecentCard />
      <TreasureCard />
    </div>
  );
}

export const dangerOptions = DANGERS.map((d) => ({ value: d, label: `${DANGER[d].label}: ${DANGER[d].examples}` }));

function DangerCard() {
  const s = useGame();
  const info = DANGER[s.place.danger];
  const party = E.encounterParty(s);

  return (
    <Card title="Location danger">
      <div className="form-row">
        <Select label={`Danger at ${s.place.name || 'this place'}`} value={s.place.danger} onChange={(v: Danger) => edit((d) => void (d.place.danger = v))} options={dangerOptions} />
      </div>
      <p className="small">
        {TERRAIN[s.place.terrain].label}, <strong>{info.label}</strong> danger. Tables are built for {party.size} character{party.size === 1 ? '' : 's'} of level {party.level} (average of the living
        party), aiming at <strong>{DIFFICULTY_LABEL[info.builtFor]}</strong> difficulty.
      </p>
      {s.settings.encounters ? (
        <p className="small">
          Automatic checks use the activity and conditions at the party’s location. Select an activity to see the current odds.
        </p>
      ) : (
        <p className="small warn-text">Automatic checks are off. Roll by hand below, or use the per-watch and per-turn numbers on the Camp and Effects & Ailments tabs.</p>
      )}
      <div className="form-row">
        <Toggle checked={s.settings.encounters} onChange={(v) => edit((d) => void (d.settings.encounters = v))} label="Roll checks automatically as time passes" />
        <Toggle checked={s.settings.srdEncounters} onChange={(v) => edit((d) => void (d.settings.srdEncounters = v))} label="Use the built-in SRD 5.2 creatures" />
      </div>
      <p className="small muted">
        Creatures from other books are built in (switch each book below). Bestiaries you import in Settings are added too, and replace built-in creatures of the same name.
      </p>
      <SourceToggles />
      <BookAdvice />
      <WaysAround topic={'encounters'} />
    </Card>
  );
}

/** Switch whole imported books in or out of the tables, e.g. a horror book between arcs. */
function SourceToggles() {
  const s = useGame();
  const counts = new Map<string, number>();
  for (const c of s.bestiary) if (c.cr && c.env?.length && !c.flags?.includes('N')) counts.set(c.source ?? '?', (counts.get(c.source ?? '?') ?? 0) + 1);
  return (
    <>
      <div className="form-row">
        <span className="small">Built-in books:</span>
        {BOOKS.map((b) => (
          <Toggle
            key={b.src}
            checked={s.settings.encounterBooks.includes(b.src)}
            onChange={(v) => edit((d) => void (d.settings.encounterBooks = v ? [...d.settings.encounterBooks.filter((x) => x !== b.src), b.src] : d.settings.encounterBooks.filter((x) => x !== b.src)))}
            label={`${b.name} (${BOOK_POOL[b.src]?.length ?? 0})`}
            title={b.blurb}
          />
        ))}
      </div>
      {counts.size > 0 && (
        <div className="form-row">
          <span className="small">Imported books:</span>
          {[...counts.entries()]
            .sort((a, b) => b[1] - a[1])
            .map(([src, n]) => (
              <Toggle
                key={src}
                checked={!s.encounterSourcesOff.includes(src)}
                onChange={(v) => edit((d) => void (d.encounterSourcesOff = v ? d.encounterSourcesOff.filter((x) => x !== src) : [...d.encounterSourcesOff, src]))}
                label={`${src} (${n})`}
              />
            ))}
        </div>
      )}
    </>
  );
}

function WhenCard() {
  const s = useGame();
  return (
    <Card title="When to roll" className="span-2">
      <div className="table-wrap">
        <table className="watch-table">
          <thead>
            <tr>
              <th>Danger</th>
              <th>Travel</th>
              <th>Exposed camp or rest</th>
              <th>Sheltered camp or rest</th>
              <th>Dungeon</th>
              <th>Base d20</th>
              <th>Tables built for</th>
            </tr>
          </thead>
          <tbody>
            {DANGERS.map((d) => {
              const i = DANGER[d];
              const here = d === s.place.danger;
              return (
                <tr key={d} style={here ? { fontWeight: 600 } : undefined}>
                  <td>
                    {here ? '▶ ' : ''}
                    {i.label}
                    <div className="small muted">{i.examples}</div>
                  </td>
                  <td>Every {i.travelHours} h</td>
                  <td>Every {i.exposedHours} h</td>
                  <td>Every {i.shelteredHours} h</td>
                  <td>Every {i.everyTurns * 10} min</td>
                  <td>{i.on === 20 ? '20' : `${i.on}–20`}</td>
                  <td>
                    <Pill tone={DIFF_TONE[i.builtFor]}>{DIFFICULTY_LABEL[i.builtFor]}</Pill>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <Rule>
        Table rule. Travel, camp, and rest share elapsed time toward the next check. Camping and resting use the same interval in the same shelter. A party stuck in place uses the exposed interval. Downtime work skips encounter checks.
        Dungeon checks use exploration turns under Dungeon exploration. Group size follows the 2024 DMG XP budget, with Deadly above High. Wilderness encounters use the opening types from <a href="https://5e.tools/book.html#xdmg,1,encounters%20with%20other%20creatures,0" target="_blank" rel="noreferrer">Encounters with Other Creatures</a>.
      </Rule>
    </Card>
  );
}

const ALL_MODS: { label: string; value: number; when: string }[] = [
  { label: 'Night', value: 1, when: 'outdoors after dark' },
  { label: 'Exposed underground', value: 1, when: 'camping or resting underground without shelter' },
  { label: 'Light in the dark', value: 1, when: 'unshielded campfire or light at night or underground, while stopped' },
  { label: 'Stuck in place', value: 2, when: 'stranded while stopped' },
  { label: 'Obvious signs', value: 1, when: 'noise, a trail, or other signs lead to the party while stopped' },
  { label: 'Fast pace', value: 1, when: 'travelling fast' },
  { label: 'Large group', value: 1, when: 'more than 6 in the party, counting mounts and hirelings' },
  { label: 'Slow pace', value: -1, when: 'travelling slowly (stealthily)' },
  { label: 'Good road', value: -1, when: 'travelling on a good road' },
  { label: 'Foul weather', value: -1, when: 'heavy rain or snow, or strong wind' },
  { label: 'Sheltered camp', value: -1, when: 'in a building, a concealed or defensible cave, or under a shelter spell' },
];

function ConditionsCard({ act }: { act: Act }) {
  const s = useGame();
  const info = DANGER[s.place.danger];
  const conditions = E.encounterConditions(s, act);
  const mods = checkModifiers(conditions);
  const interval = encounterIntervalMinutes(s.place.danger, conditions);
  const banked = act === 'explore' ? s.exploreTurns * 10 : s.encounterClock;
  const nextIn = act === 'explore' ? Math.max(10, interval - banked) : nextEncounterMinutes(interval, banked);
  const windowHours = act === 'explore' ? 1 : 8;
  const risk = encounterRisk(E.encounterTable(s), conditions, windowHours * 60, banked);
  const total = mods.reduce((a, m) => a + m.value, 0);
  const active = new Set(mods.map((m) => m.label));
  const need = naturalNeeded(info.on, total);
  return (
    <Card title="Rolling conditions">
      {act !== 'travel' && <div className="form-row">
        <Toggle checked={!!s.place.encounterStuck} onChange={(stuck) => edit((d) => { d.place.encounterStuck = stuck; })}
          label="The party is stuck in place" />
        <Toggle checked={!!s.place.encounterObviousSigns} onChange={(signs) => edit((d) => { d.place.encounterObviousSigns = signs; })}
          label="Noise or a trail gives away the party’s position" />
        {s.place.shelter === 'cave' && <Toggle checked={!!s.place.encounterConcealedCave}
          onChange={(concealed) => edit((d) => { d.place.encounterConcealedCave = concealed; })}
          label="Concealed or defensible cave" />}
      </div>}
      <ul className="plain small">
        {ALL_MODS.map((m) => (
          <li key={m.label} className={active.has(m.label) ? '' : 'muted'}>
            {active.has(m.label) ? '✔' : '·'} <strong>{m.label}</strong> {m.value > 0 ? `+${m.value}` : m.value}: {m.when}
          </li>
        ))}
      </ul>
      <p className="small">
        Right now: d20 {total ? (total > 0 ? `+${total}` : total) : '+0'}. An encounter on a natural {need === 20 ? '20' : `${need}–20`} ({pct(checkChance(info.on, total))} a check).
      </p>
      {s.settings.encounters && <div className="small">
        <p>Checks every {formatDuration(interval)}. Next check in {formatDuration(nextIn)}.</p>
        <p>Over {windowHours} h at current conditions ({risk.checks} checks): <strong>{(risk.encounter * 100).toFixed(1)}%</strong> any result, <strong>{(risk.creature * 100).toFixed(1)}%</strong> any creature group, <strong>{(risk.hostile * 100).toFixed(1)}%</strong> a Hostile group.</p>
        <p className="muted">Hostile is the starting attitude. The GM decides whether the creatures attack, negotiate, or use Fight or Flight.</p>
      </div>}
      <div className="btn-row">
        <button className="primary" onClick={() => dispatch((st, cx) => E.checkForEncounter(st, cx, act))}>
          Roll encounter check
        </button>
        <button onClick={() => dispatch((st, cx) => E.rollRandomEncounter(st, cx, act))} title="Skip the check: something turns up">
          Roll on the table
        </button>
      </div>
      <Rule>Table rule: + makes an encounter more likely, − less likely. The modifiers are added to the d20, and a natural 20 always brings an encounter.</Rule>
    </Card>
  );
}

function TableCard({ act }: { act: Act }) {
  const s = useGame();
  const [terrain, setTerrain] = useState<TerrainType | 'here'>('here');
  const [danger, setDanger] = useState<Danger | 'here'>('here');
  const t = E.encounterTable(s, terrain === 'here' ? s.place.terrain : terrain, danger === 'here' ? s.place.danger : danger);
  const isHere = (terrain === 'here' || terrain === s.place.terrain) && (danger === 'here' || danger === s.place.danger);
  return (
    <Card
      title={`Random encounters: ${TERRAIN[t.terrain].label}, ${DANGER[t.danger].label} (d100)`}
      className="span-2"
      actions={
        isHere && (
          <button className="ghost" onClick={() => dispatch((st, cx) => E.rollRandomEncounter(st, cx, act))}>
            Roll d100
          </button>
        )
      }
    >
      <div className="form-row">
        <Select
          label="Terrain"
          value={terrain}
          onChange={(v: TerrainType | 'here') => setTerrain(v)}
          options={[{ value: 'here' as const, label: `Here (${TERRAIN[s.place.terrain].label})` }, ...(Object.keys(TERRAIN) as TerrainType[]).map((k) => ({ value: k, label: TERRAIN[k].label }))]}
        />
        <Select
          label="Danger"
          value={danger}
          onChange={(v: Danger | 'here') => setDanger(v)}
          options={[{ value: 'here' as const, label: `Here (${DANGER[s.place.danger].label})` }, ...DANGERS.map((d) => ({ value: d, label: DANGER[d].label }))]}
        />
      </div>
      <div className="table-wrap">
        <table className="watch-table">
          <thead>
            <tr>
              <th>d100</th>
              <th>Encounter</th>
              <th>CR</th>
              <th>Type</th>
              <th>Average XP</th>
              <th>Difficulty</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {t.rows.map((r) => (
              <tr key={`${r.from}-${r.text}`}>
                <td>{r.from === r.to ? String(r.from).padStart(2, '0') : `${String(r.from).padStart(2, '0')}–${r.to === 100 ? '00' : String(r.to).padStart(2, '0')}`}</td>
                <td>
                  {r.text}
                  {r.creature?.source && r.creature.source !== 'SRD 5.2' && <span className="small muted"> ({r.creature.source})</span>}
                </td>
                <td>{r.creature?.cr ?? ''}</td>
                <td className="small">{r.creature ? `${r.creature.size} ${r.creature.type}` : 'no fight'}</td>
                <td>{r.xp ?? ''}</td>
                <td>{r.difficulty && <Pill tone={DIFF_TONE[r.difficulty]}>{DIFFICULTY_LABEL[r.difficulty]}</Pill>}</td>
                <td>
                  {r.creature && (
                    <button className="ghost small" title="Leave this creature out of every table" onClick={() => edit((d) => void d.encounterExclude.push(r.creature!.name))}>
                      ✕
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {(() => {
        const triv = t.rows.filter((r) => r.difficulty === 'trivial').reduce((a, r) => a + r.to - r.from + 1, 0);
        const fights = t.rows.filter((r) => r.creature).reduce((a, r) => a + r.to - r.from + 1, 0);
        return fights > 0 && triv / fights > 0.3 && t.danger !== 'safe' ? (
          <p className="small warn-text">
            Few creatures that live here are a match for level {t.party.level}, so some rows are trivial filler. Switching on more books above adds more, or treat this area as a legendary creature&apos;s domain.
          </p>
        ) : null;
      })()}
      {t.rows.every((r) => r.kind === 'peaceful') && <p className="small warn-text">No creatures fit this terrain and party. Switch on the SRD creatures or more books above.</p>}
      {s.encounterExclude.length > 0 && (
        <p className="small">
          Left out:{' '}
          {s.encounterExclude.map((n) => (
            <button key={n} className="ghost small" title="Put back in the tables" onClick={() => edit((d) => void (d.encounterExclude = d.encounterExclude.filter((x) => x !== n)))}>
              {n} ↺
            </button>
          ))}
        </p>
      )}
      <Rule>
        Built from the creatures that live in this terrain (5etools environment tags), weighted toward natives over travellers, spread across Challenge Ratings, and sized to the danger level&apos;s XP budget.
        Leaders bring followers, solitary creatures come alone, only swimmers and fliers reach a ship, tame animals are left out, and legendary creatures are rare outside their lairs. When a
        creature turns up, the app rolls how many, their starting attitude (from alignment), and how far away they are (DMG Travel Terrain table). Creatures from the System Reference Document 5.2 (CC BY 4.0).
      </Rule>
    </Card>
  );
}

function EncounterDistanceCard() {
  const { measure, measureText } = useUnits();
  const s = useGame();
  const [noise, setNoise] = useState<Noise>('normal');
  const underwater = s.place.underwaterVisibility;
  const lastNoise = s.log.find((entry) => entry.text.endsWith('(Audible Distance).'));
  return (
    <Card title="Audible and underwater distances" className="span-2">
      <div className="form-row">
        <Select label="Noise" value={noise} onChange={setNoise} options={Object.entries(NOISE).map(([value, entry]) => ({ value: value as Noise, label: entry.label }))} />
        <button className="small" onClick={() => dispatch((state, ctx) => E.rollAudibleDistance(state, ctx, noise))}>Roll audible distance</button>
        <Select<UnderwaterVisibility | ''>
          label="Encounter visibility"
          value={underwater ?? ''}
          onChange={(v) => edit((state) => { state.place.underwaterVisibility = v || undefined; })}
          options={[
            { value: '', label: 'Above water (use terrain)' },
            ...Object.entries(UNDERWATER_DISTANCE).map(([value, entry]) => ({ value: value as UnderwaterVisibility, label: `${entry.label} (${measure(entry.feet, 'ft')})` })),
          ]}
        />
      </div>
      {lastNoise && <p className="small" aria-live="polite">{measureText(lastNoise.text)}</p>}
      <Rule>Audible distance measures how far a sound carries from camp or another source. Underwater visibility sets the starting distance for encounter rolls.</Rule>
    </Card>
  );
}

function RecentCard() {
  const { measureText } = useUnits();
  const s = useGame();
  const recent = s.log.filter((l) => l.text.startsWith('Random encounter')).slice(0, 6);
  return (
    <Card title="Recent encounters" className="span-2">
      {recent.length === 0 && <p className="muted small">No random encounters yet.</p>}
      <ul className="plain">
        {recent.map((l) => (
          <li key={l.id} className={`small ${l.tone === 'bad' ? 'bad-text' : ''}`}>
            <span className="muted">{formatClockText(l.stamp, s.settings.clockFormat)}</span> {formatClockText(measureText(l.text), s.settings.clockFormat)}
            {l.sense && (
              <div>
                <em>Players: {senseText(s, l.charIds ?? [], l.sense)}</em>
              </div>
            )}
          </li>
        ))}
      </ul>
    </Card>
  );
}
