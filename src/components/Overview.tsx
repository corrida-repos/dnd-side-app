import { formatClockText } from '../rules/calendar';
import { MeasureInput, useUnits } from './Measurements';
import { MapCommissionsCard } from './MapCommissionsCard';
import { ArtCard } from './ArtCard';
import { BrelandCard } from './Breland';
import { DANGER, DANGERS, type Danger } from '../rules/encounters';
import { useState } from 'react';
import { DUNGEON_THEMES, type DungeonTheme } from '../rules/dungeonGenerator';
import { useGame, dispatch, edit } from '../state/store';
import * as E from '../state/engine';
import { attentionItems } from './attention';
import { PlayerSummaryCard } from './PlayerTodos';
import { goTo } from './nav';
import { CLIMATES, environmentEffects, temperatureAt, weatherSummary, type ClimateId, type Weather } from '../rules/weather';
import { formatClock, formatDate, formatDuration } from '../rules/calendar';
import { PACES, foodNeedLb, waterNeedPints } from '../rules/survival';
import { Card, Meter, Num, Pill, Rule, Select, Text, Toggle } from './common';
import { Debuffs } from './Debuffs';
import { focusOn } from './focus';
import { groupLog, senseText } from './senseView';
import type { Pace, Shelter, TravelTarget, WaterQuality } from '../state/types';
import { TERRAIN, TERRAIN_FOR_CLIMATE, maxPaceFor, type TerrainType } from '../rules/terrain';
import { readSky, rangeLabel } from '../rules/skyclock';
import { DEEP_SNOW_IN, groundDifficulty, OBSTACLES } from '../rules/ground';
import { WaysAround } from './WaysAround';
import type { TopicId } from '../rules/shortcuts';
import { CARTOGRAPHER, IMPROVISED_MAP_DC, IMPROVISED_STARGAZE_DC, MAP_DC, NAVIGATOR, STARGAZE_DC, mapName } from '../rules/tools';
import { canTravelAboard, transportMode } from '../rules/containers';

/**
 * The DM's dashboard, in the order play needs it: what is waiting on you, how the party is doing,
 * what the world is doing to them, then the clock and who does which job.
 */
export function Overview() {
  return (
    <div className="grid">
      <AttentionCard />
      <PlayerSummaryCard />
      <PendingCard />
      <PartyStatusCard />
      <EffectsCard />
      <RecentLog />
    </div>
  );
}

/** Destination, movement, and events on the road. */
export function TravelTab() {
  return (
    <div className="grid">
      <TravelDestinationCard />
      <TravelCard />
      <PlaceCard />
      <RecentLog />
      <BrelandCard />
      <MapCommissionsCard />
      <ArtCard />
    </div>
  );
}

function AttentionCard() {
  const { measureText } = useUnits();
  const s = useGame();
  const [showSecret, setShowSecret] = useState(true);
  const items = attentionItems(s).filter((i) => showSecret || !i.dmOnly);
  const secrets = attentionItems(s).some((i) => i.dmOnly);
  return (
    <Card title={<>Needs attention {items.length > 0 && <Pill tone={items.some((i) => i.tone === 'bad') ? 'bad' : 'warn'}>{items.length}</Pill>}</>} className={`attention ${items.length ? 'span-2' : 'quiet'}`}>
      {items.length === 0 ? (
        <p className="muted small">Nothing waiting on you.</p>
      ) : (
        <ul className="plain attention-list">
          {items.map((i) => (
            <li key={i.id} className={`attention-item ${i.tone}`}>
              <span>
                {i.dmOnly && <Pill tone="muted">DM only</Pill>} {formatClockText(measureText(i.text), s.settings.clockFormat)}
              </span>
              {i.tab !== 'overview' && (
                <button className="ghost small" onClick={() => (i.charId ? focusOn(i.charId, i.tab) : goTo(i.tab))}>
                  Open
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {secrets && (
        <button className="ghost tiny" onClick={() => setShowSecret(!showSecret)} title="Hide secrets when players can see the screen">
          {showSecret ? 'Hide DM-only items' : 'Show DM-only items'}
        </button>
      )}
    </Card>
  );
}

/**
 * Rests and the time of day. The clock itself and the time and rest buttons live in the bar at the top of every page;
 * this card holds what they don't: the Long Rest countdown, interrupted rests, and reading the sky.
 */
export function ClockCard({ sky = true }: { sky?: boolean }) {
  const s = useGame();
  const [peek, setPeek] = useState(false);
  return (
    <Card title="Rest and the sky">
      {s.settings.noTimepiece && (
        <p className="small">
          {peek ? (
            <>
              Exact time: <b>{formatClock(s.minutes, s.settings.clockFormat)}</b>, {formatDate(s.calendar, s.startYear, s.dayIndex)}.{' '}
            </>
          ) : null}
          <button className="ghost small" onClick={() => setPeek(!peek)} title="For the DM: show or hide the exact clock">
            {peek ? 'Hide exact time' : 'DM: show exact time'}
          </button>
        </p>
      )}
      <LongRestTracker />
      <RestPlans />
      <InterruptPanel />
      {sky && <SkyLine />}
      <WaysAround topic={s.settings.noTimepiece ? ['timekeeping', 'shortRest', 'longRest'] : ['shortRest', 'longRest', 'timekeeping']} />
    </Card>
  );
}

function InterruptPanel() {
  const s = useGame();
  const [kind, setKind] = useState<'long' | 'short'>('long');
  const [after, setAfter] = useState(180);
  const [reason, setReason] = useState<E.InterruptReason>('combat');
  const [noise, setNoise] = useState<'loud' | 'quiet'>('quiet');
  const [dc, setDc] = useState(12);
  const [resume, setResume] = useState(true);
  const total = kind === 'long' ? 480 : 60;
  const breaks = reason !== 'disturbance';
  let outcome: string;
  if (!breaks) outcome = 'Sleepers may wake, then everyone goes back to sleep. The rest still counts.';
  else if (kind === 'short') outcome = 'An interrupted Short Rest gives no benefits.';
  else if (resume) outcome = `The party resumes afterwards: ${formatDuration(total - after + 60)} more (1 extra hour), then full Long Rest benefits.`;
  else outcome = after >= 60 ? 'The Long Rest is abandoned, with Short Rest benefits because at least 1 hour had passed.' : 'The Long Rest is abandoned less than an hour in, with no benefits.';
  return (
    <details className="interrupt">
      <summary>Interrupt a rest</summary>
      <div className="form-row">
        <Select
          label="Rest"
          value={kind}
          onChange={(v) => (setKind(v), setAfter(Math.min(after, v === 'long' ? 479 : 59)))}
          options={[
            { value: 'long', label: 'Long Rest (8 h)' },
            { value: 'short', label: 'Short Rest (1 h)' },
          ]}
        />
        <Num label="Interrupted after" value={after} onChange={(v) => setAfter(Math.max(0, Math.min(total - 1, Math.round(v))))} min={0} max={total - 1} step={kind === 'long' ? 30 : 10} suffix="min" width={4} />
        <Select label="What happens" value={reason} onChange={setReason} options={(Object.keys(E.INTERRUPT_LABEL) as E.InterruptReason[]).map((k) => ({ value: k, label: E.INTERRUPT_LABEL[k] }))} />
      </div>
      {kind === 'long' && (
        <div className="form-row">
          {reason === 'disturbance' ? (
            <>
              <Select
                label="How loud"
                value={noise}
                onChange={setNoise}
                options={[
                  { value: 'quiet', label: 'Quiet (sleepers make a passive Perception check)' },
                  { value: 'loud', label: 'Loud (wakes everyone)' },
                ]}
              />
              {noise === 'quiet' && <Num label="DC to notice" value={dc} onChange={(v) => setDc(Math.round(v))} width={2} />}
            </>
          ) : (
            <Toggle checked={resume} onChange={setResume} label="Resume the rest afterwards (+1 hour)" />
          )}
        </div>
      )}
      <p className="small">{outcome}</p>
      <button
        className="primary"
        onClick={() => dispatch((st, cx) => E.interruptedRest(st, cx, { kind, after, reason, noise: breaks ? 'loud' : noise, dc, resume }))}
        disabled={kind === 'long' && !E.canLongRest(s).ok}
      >
        Rest, interrupted after {formatDuration(Math.max(1, after))}
      </button>
      <Rule>
        In 2024, a rest is broken by rolling Initiative, casting a spell other than a cantrip, taking damage, or 1 hour of walking or exertion. Whoever is on watch is awake. Sleepers notice a quiet threat if their passive Perception
        − 5 (asleep, table rule) meets the DC, a loud one wakes everyone, and anyone still asleep needs someone to use an action to shake them awake. Characters unconscious from wounds can&apos;t be shaken awake.
      </Rule>
    </details>
  );
}

function SkyLine() {
  const s = useGame();
  const sky = readSky(s.minutes % 1440, E.seasonOf(s), s.weather, !!CLIMATES[s.weather.climate].noWeather);
  const pcs = s.characters.filter((c) => c.kind !== 'mount' && c.diedAt == null);
  const [who, setWho] = useState(pcs[0]?.id ?? '');
  return (
    <div className="sky">
      <p className="small">
        <b>
          {sky.phase} ({rangeLabel(sky)})
        </b>
        : {sky.cue}
      </p>
      <div className="btn-row tight">
        <Select value={who} onChange={setWho} options={pcs.map((c) => ({ value: c.id, label: c.name }))} />
        <button className="small" disabled={!who} onClick={() => dispatch((st, cx) => E.readTheSky(st, cx, who))}>
          Read the sky (Survival DC {({ clear: 10, overcast: 15, none: 20 } as const)[sky.view]})
        </button>
      </div>
      <p className="small muted">Table rule: a success also hints at tomorrow&apos;s weather; beating the DC by 5 reads it exactly, and tomorrow holds to it.</p>
    </div>
  );
}

function RestPlans() {
  const s = useGame();
  const plans = s.characters
    .filter((c) => c.restFocus)
    .map((c) => {
      const it = c.items.find((i) => i.id === c.restFocus!.itemId);
      const verb = c.restFocus!.action === 'attune' ? 'attunes to' : c.restFocus!.action === 'identify' ? 'identifies' : 'ends attunement to';
      return it ? `${c.name} ${verb} the ${it.name}` : null;
    })
    .filter(Boolean);
  if (!plans.length) return null;
  return <p className="small good-text">During the next rest: {plans.join('; ')}.</p>;
}

function LongRestTracker() {
  const s = useGame();
  const wait = E.minutesUntilLongRest(s);
  const since = E.minutesSinceLongRest(s);
  const pct = since == null ? 100 : Math.min(100, (since / E.LONG_REST_COOLDOWN) * 100);
  return (
    <div className="rest-tracker">
      <div className="rest-tracker-head">
        {wait > 0 ? (
          <>
            <b>Long Rest in {formatDuration(wait)}</b>
            <span className="muted small"> · possible from {formatClock((s.minutes + wait) % E.MIN_PER_DAY, s.settings.clockFormat)}{s.minutes + wait >= E.MIN_PER_DAY ? ' tomorrow' : ''}</span>
          </>
        ) : (
          <b className="good-text">Long Rest available</b>
        )}
        <span className="muted small"> · {since == null ? 'no Long Rest tracked yet' : `${formatDuration(since)} since the last one ended`}</span>
      </div>
      {s.settings.sleepDeprivation && <SleepLine />}
      <span className="meter wide-meter" role="meter" aria-valuenow={Math.round(pct)} aria-valuemax={100}>
        <span className={`meter-fill ${wait > 0 ? 'meter-warn' : 'meter-good'}`} style={{ width: `${pct}%` }} />
      </span>
    </div>
  );
}

function SleepLine() {
  const s = useGame();
  const awake = E.minutesAwake(s);
  const next = E.nextSleepCheck(s);
  const tone = next.inMinutes <= 4 * 60 || awake >= E.MIN_PER_DAY ? 'bad-text' : next.inMinutes <= 8 * 60 ? 'warn-text' : 'muted';
  return (
    <div className={`small ${tone}`}>
      Awake for {formatDuration(awake)}. Sleep deprivation save (DC {next.dc}) in {formatDuration(next.inMinutes)} unless the party finishes a Long Rest.
    </div>
  );
}

export function WeatherCard() {
  const { measure, amount } = useUnits();
  const s = useGame();
  const w = s.weather;
  const t = E.tempNow(s);
  const clim = CLIMATES[w.climate];
  const locked = !!E.committedWeather(s);
  const [source, setSource] = useState('');
  const [days, setDays] = useState(1);
  const forecasts = (s.magicalForecasts ?? [])
    .map(({ weather }) => weather.dayIndex)
    .filter((day, i, all) => day >= s.dayIndex && all.indexOf(day) === i)
    .sort((a, b) => a - b)
    .flatMap((day) => E.committedWeather(s, day) ?? []);
  const setW = (patch: Partial<Weather>) =>
    edit((d) => {
      d.weather = { ...d.weather, ...patch, edited: true };
      d.weatherHistory = [d.weather, ...d.weatherHistory.filter((x) => x.dayIndex !== d.dayIndex)];
    });
  const curve = [0, 3, 6, 9, 12, 15, 18, 21].map((h) => ({ h, t: temperatureAt(w, h * 60) }));
  return (
    <Card
      title="Weather today"
      actions={
        <button className="ghost" disabled={locked} onClick={() => dispatch(E.rerollWeather)} title={locked ? "Today follows the magical forecast" : "Roll today’s weather again"}>
          Reroll
        </button>
      }
    >
      <div className="weather-now">
        <span className="temp">{measure(t, '°F')}</span>
        <span>
          {weatherSummary(w, t)}
          <br />
          <span className="muted small">
            High {measure(w.high, '°F')} · Low {measure(w.low, '°F')} · {clim.label}, {w.season}
          </span>
        </span>
      </div>
      <div className="curve">
        {curve.map((p) => (
          <span key={p.h} className={p.t <= 0 ? 'cold' : p.t >= 100 ? 'hot' : ''}>
            <b>{measure(p.t, '°F')}</b>
            <small>{s.settings.clockFormat === '12h' ? formatClock(p.h * 60, '12h').replace(':00', '') : `${String(p.h).padStart(2, '0')}h`}</small>
          </span>
        ))}
      </div>
      {!clim.noWeather && (
        <details>
          <summary>{locked ? 'Weather rolls' : 'Rolls and manual override'}</summary>
          <ul className="rolls">
            <li>
              Temperature d20: <b>{w.tempRoll}</b>{' '}
              {w.tempShift === 0 ? '(normal for the season)' : `(${w.tempShift > 0 ? 'warmer' : 'colder'} by ${measure(Math.abs(w.tempShift), 'deltaF')})`}. Base {amount(w.baseHigh, '°F')}/{measure(w.baseLow, '°F')}
              {w.altitudeAdj ? `, altitude ${measure(w.altitudeAdj, 'deltaF')}` : ''}.
            </li>
            <li>
              Wind d20: <b>{w.windRoll}</b> → {w.wind}
            </li>
            <li>
              Precipitation d20: <b>{w.precipRoll}</b>
              {w.precipAdj ? ` ${w.precipAdj > 0 ? '+' : ''}${w.precipAdj} climate` : ''} → {w.precip}
            </li>
          </ul>
          {!locked && <div className="form-row">
            <MeasureInput unit="°F" label="High" value={w.high} onChange={(v) => setW({ high: v })} />
            <MeasureInput unit="°F" label="Low" value={w.low} onChange={(v) => setW({ low: v })} />
            <Select label="Wind" value={w.wind} options={['none', 'light', 'strong'] as const} onChange={(v) => setW({ wind: v })} />
            <Select label="Precipitation" value={w.precip} options={['none', 'light', 'heavy'] as const} onChange={(v) => setW({ precip: v })} />
          </div>}
        </details>
      )}
      {forecasts.length > 0 && <details open>
        <summary>Committed daily weather for {s.place.name || 'this location'}</summary>
        <ul>
          {forecasts.map((f) => (
            <li key={f.dayIndex}>{formatDate(s.calendar, s.startYear, f.dayIndex)} · {weatherSummary(f, temperatureAt(f, 12 * 60))} at noon · {amount(f.high, '°F')}/{measure(f.low, '°F')}</li>
          ))}
        </ul>
      </details>}
      <details>
        <summary>Generate weather for a DM-approved magical reading</summary>
        <p className="small muted">Use after the effect grants an accurate answer, such as a deity answering a weather question through Commune. The tracker commits local weather for the chosen window. Give players only what the effect reveals.</p>
        <div className="form-row">
          <Text label="Spell or effect" value={source} onChange={setSource} />
          <Num label="Duration from now (days)" min={1} max={366} value={days} onChange={(n) => setDays(Math.round(n))} />
          <button disabled={!source.trim()} onClick={() => dispatch((st, cx) => E.confirmMagicalWeather(st, cx, source, days))}>Generate and commit</button>
        </div>
        <button className="small" onClick={() => dispatch(E.readInfernalMachineWeather)}>Infernal Machine of Lum the Mad (property 56, 24 hours)</button>
      </details>
      {s.weatherHistory.length > 1 && (
        <div className="history">
          {s.weatherHistory.slice(1, 7).map((h) => (
            <span key={h.dayIndex} title={formatDate(s.calendar, s.startYear, h.dayIndex)}>
              {amount(h.high, '°F')}/{measure(h.low, '°F')} {h.precip !== 'none' ? (h.precip === 'heavy' ? '⛈' : '🌧') : h.wind === 'strong' ? '💨' : '☀'}
            </span>
          ))}
        </div>
      )}
    </Card>
  );
}

/** The weather topics, most pressing first: heat or cold when extreme, then storms, then altitude. */
function conditionTopics(temp: number, w: { wind: string; precip: string }, altitudeFt: number): TopicId[] {
  const score: Record<'cold' | 'heat' | 'weather' | 'altitude', number> = {
    cold: temp <= 0 ? 4 : temp <= 32 ? 1 : 0,
    heat: temp >= 100 ? 4 : temp >= 90 ? 1 : 0,
    weather: w.wind === 'strong' || w.precip === 'heavy' ? 3 : 0,
    altitude: altitudeFt >= 10000 ? 2 : 0,
  };
  return (['cold', 'heat', 'weather', 'altitude'] as const).slice().sort((a, b) => score[b] - score[a]);
}

function EffectsCard() {
  const s = useGame();
  const aff = E.currentAffinities(s);
  const uncovered = s.characters.filter((c) => c.exhaustion < 6 && !E.hasWarmCover(c)).map((c) => c.name);
  const effects = environmentEffects({
    weather: s.weather,
    tempNow: E.tempNow(s),
    place: s.place,
    fire: s.fire,
    minutes: s.minutes,
    coldNightF: s.settings.coldNights && !E.campfireWarms(s) ? s.settings.coldNightF : null,
    uncovered,
  });
  return (
    <Card title="Conditions right now">
      <ul className="effects">
        {aff.length > 0 && (
          <li className="effect effect-info">
            <b>Weather and damage (table rule)</b>
            <span className="affinities">
              {aff.map((a) => (
                <Pill key={a.type} tone={a.dir > 0 ? 'good' : 'bad'} title={a.why}>
                  {a.type} {a.dir > 0 ? '+1' : '−1'} per die
                </Pill>
              ))}
            </span>
            <span>
              {aff.map((a) => `${a.type} ${a.dir > 0 ? 'favored' : 'hindered'} by ${a.why}`).join('; ')}. Favored damage deals +1 per damage die. Hindered damage deals −1 per die, minimum 1 per die.
            </span>
          </li>
        )}
        {effects.map((e) => (
          <li key={e.id} className={`effect effect-${e.tone}`}>
            <b>{e.title}</b>
            <span>{e.detail}</span>
          </li>
        ))}
      </ul>
      <WaysAround topic={conditionTopics(E.tempNow(s), s.weather, s.place.altitudeFt)} />
    </Card>
  );
}

function PendingCard() {
  const s = useGame();
  if (!s.pending.length) return null;
  return (
    <Card title={`Saving throws to resolve (${s.pending.length})`} className="span-2 attention">
      <ul className="pending">
        {s.pending.map((p) => {
          const c = E.charById(s, p.charId);
          return (
            <li key={p.id}>
              <span>
                <b>{c?.name ?? '?'}</b>: Con save DC {p.dc} vs {p.reason}
                {p.mode !== 'normal' && <Pill tone="warn">{p.mode}</Pill>} <span className="muted small">{formatClockText(p.stamp, s.settings.clockFormat)}</span>
              </span>
              <span className="btn-row tight">
                <button onClick={() => dispatch((st, cx) => E.resolvePending(st, cx, p.id, 'roll'))}>Roll</button>
                <button className="good" onClick={() => dispatch((st, cx) => E.resolvePending(st, cx, p.id, 'pass'))}>
                  Pass
                </button>
                <button className="bad" onClick={() => dispatch((st, cx) => E.resolvePending(st, cx, p.id, 'fail'))}>
                  Fail
                </button>
              </span>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

function PartyStatusCard() {
  const { measure, water } = useUnits();
  const s = useGame();
  const exp = E.exposure(s, 'camp');
  const t = E.tempNow(s);
  const hot = s.weather.high >= 100;
  return (
    <Card title="Party status" className="span-2">
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Name</th>
              <th>HP</th>
              <th>Debuffs</th>
              <th>Food today</th>
              <th>Water today</th>
              <th>Carrying</th>
              <th>Temperature</th>
            </tr>
          </thead>
          <tbody>
            {s.characters.map((c) => {
              const fNeed = foodNeedLb(c);
              const wNeed = waterNeedPints(c, hot, s.settings.doubleWaterInHeat);
              let tempStatus = 'Comfortable';
              let tone: 'good' | 'warn' | 'bad' | 'muted' = 'muted';
              if (t <= 0) {
                const prot = E.coldProtection(c, 'camp', s.settings.coldGear2014);
                tempStatus = !exp.cold ? exp.reason : prot ? prot : 'Exposed to the cold';
                tone = !exp.cold || prot ? 'good' : 'bad';
              } else if (t >= 100) {
                const prot = E.heatProtection(c, E.hasDrinkableWater(s, c, 'camp'));
                tempStatus = !exp.heat ? exp.reason : prot ? prot : `Exposed to the heat (hour ${c.heatHours})`;
                tone = !exp.heat || prot ? 'good' : 'bad';
              }
              return (
                <tr key={c.id}>
                  <td>
                    <button className="link" onClick={() => focusOn(c.id)} title={`Open ${c.name}'s character sheet`}>
                      <b>{c.name}</b>
                    </button>
                    <div className="muted small">
                      {c.className} {c.level} · {c.size}
                    </div>
                  </td>
                  <td className="nowrap">
                    <button className="link" onClick={() => focusOn(c.id, 'gear')} title={`Damage, heal and Hit Point Dice for ${c.name}`}>
                      <b className={c.hp === 0 ? 'bad-text' : c.hp * 2 < c.maxHp ? 'warn-text' : ''}>
                        {c.hp}/{c.maxHp}
                      </b>
                    </button>
                    {c.tempHp > 0 && <span className="muted small"> +{c.tempHp}</span>}
                    <br />
                    <Meter value={c.hp} max={c.maxHp} tone={c.hp * 2 >= c.maxHp ? 'good' : c.hp > 0 ? 'warn' : 'bad'} />
                  </td>
                  <td>
                    <Debuffs c={c} now={E.absNow(s)} load={E.carriedLoad(s, c)} />
                    {c.armorKind !== 'none' && !c.armorWorn && <Pill tone="warn">Armor off</Pill>}
                    {s.settings.coldNights && s.weather.low <= s.settings.coldNightF && !E.hasWarmCover(c) && <Pill tone="warn" title="No Bedroll, Blanket or cold weather gear for tonight">No warm cover</Pill>}
                  </td>
                  <td>
                    {c.needsFood ? (
                      <>
                        <Meter value={c.ateLbToday} max={fNeed} /> {measure(c.ateLbToday, 'lb')} / {measure(fNeed, 'lb')}
                      </>
                    ) : (
                      <span className="muted">Doesn't eat</span>
                    )}
                  </td>
                  <td>
                    {c.needsWater ? (
                      <>
                        <Meter value={c.drankPintsToday} max={wNeed} /> {water(c.drankPintsToday)} / {water(wNeed)}
                      </>
                    ) : (
                      <span className="muted">Doesn't drink</span>
                    )}
                  </td>
                  <td className="small">
                    {measure(c.rationsLb, 'lb')} rations
                    <br />
                    {water(c.waterPints)} water{c.waterUnsafe && <span className="bad-text"> (unpurified)</span>}
                  </td>
                  <td>
                    <Pill tone={tone}>{tempStatus}</Pill>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="muted small">
        Camp stores: {measure(s.stores.foodLb, 'lb')} food, {measure(s.stores.waterGal, 'gal')} water{s.stores.foodRawLb + s.stores.waterUnsafeGal > 0 ? `, plus ${measure(s.stores.foodRawLb, 'lb')} raw food and ${measure(s.stores.waterUnsafeGal, 'gal')} water still to cook or purify` : ''}. Survival is checked at midnight: drinking less than half your water gives 1 Exhaustion level. Eating less than half your food
        means a DC 10 Con save. After 5 days with no food you gain a level every day.
      </p>
      <WaysAround topic={['exhaustion', 'saves', 'dying', 'fear']} />
    </Card>
  );
}

function TravelDestinationCard() {
  const { measure } = useUnits();
  const s = useGame();
  const trip = s.travel.destination;
  const [name, setName] = useState('');
  const [kind, setKind] = useState<TravelTarget['kind']>('outdoors');
  const [miles, setMiles] = useState(12);
  const [dungeonId, setDungeonId] = useState('');
  const [siteName, setSiteName] = useState('');
  const [theme, setTheme] = useState<DungeonTheme>('caverns');
  const dungeon = s.dungeons?.find((entry) => entry.id === dungeonId) ?? s.dungeons?.[0];
  const target: TravelTarget | undefined = kind === 'dungeon'
    ? dungeon && { kind, dungeonId: dungeon.id }
    : name.trim() ? { kind, name: name.trim() } : undefined;
  if (!trip) return (
    <Card title="Travel destination">
      <form className="form-row" onSubmit={(event) => {
        event.preventDefault();
        if (target) dispatch((d, ctx) => E.startTravel(d, ctx, target, miles));
      }}>
        <Select label="Destination type" value={kind} onChange={setKind} options={[
          { value: 'outdoors', label: 'Outdoor location' }, { value: 'town', label: 'Settlement' }, { value: 'dungeon', label: 'Saved dungeon' },
        ]} />
        {kind === 'dungeon'
          ? <Select label="Dungeon" value={dungeon?.id ?? ''} onChange={setDungeonId} options={s.dungeons?.length
            ? s.dungeons.map((entry) => ({ value: entry.id, label: entry.name }))
            : [{ value: '', label: 'No saved dungeons' }]} />
          : <Text label="Destination" value={name} onChange={setName} />}
        {kind === 'town' && !!s.towns?.length && <Select label="Use a saved settlement" value={s.towns.some((town) => town.name === name) ? name : ''} onChange={setName}
          options={[{ value: '', label: 'Enter a settlement name' }, ...s.towns.map((town) => ({ value: town.name, label: town.name }))]} />}
        <MeasureInput label="Distance" unit="miles" value={miles} onChange={setMiles} min={0.01} step="any" />
        <button className="primary" type="submit" disabled={!target || !Number.isFinite(miles) || miles <= 0 || E.waitingForDeadline(s)}>Set out</button>
      </form>
    </Card>
  );
  return (
    <Card title={`Travelling to ${trip.name}`}>
      <p><b>{measure(+trip.remainingMiles.toFixed(2), 'miles')}</b> remaining of {measure(trip.miles, 'miles')}.</p>
      {trip.discovery ? <>
        <p>Found along the way: <b>{trip.discovery.name}</b></p>
        <div className="btn-row">
          <button className="primary" disabled={E.waitingForDeadline(s)} onClick={() => dispatch((d, ctx) => E.decideTravelDiscovery(d, ctx, true))}>Stop and explore</button>
          <button disabled={E.waitingForDeadline(s)} onClick={() => dispatch((d, ctx) => E.decideTravelDiscovery(d, ctx, false))}>Pass by</button>
        </div>
      </> : <>
        <div className="btn-row">
          <button onClick={() => dispatch((d, ctx) => E.setAdventureState(d, ctx, 'nature'))}>Stop to camp</button>
          <button className="ghost" onClick={() => dispatch(E.stopTravel)}>End trip here</button>
        </div>
        <details>
          <summary>Record a dungeon found on the road</summary>
          <form className="form-row" onSubmit={(event) => {
            event.preventDefault();
            dispatch((d, ctx) => E.recordTravelDiscovery(d, ctx, siteName, theme));
            setSiteName('');
          }}>
            <Text label="Site name" value={siteName} onChange={setSiteName} />
            <Select label="Dungeon type" value={theme} onChange={setTheme}
              options={(Object.keys(DUNGEON_THEMES) as DungeonTheme[]).map((value) => ({ value, label: DUNGEON_THEMES[value].name }))} />
            <button type="submit" disabled={!siteName.trim()}>Record discovery</button>
          </form>
        </details>
      </>}
    </Card>
  );
}

function TravelObstacles() {
  const s = useGame();
  const { measureText } = useUnits();
  const [name, setName] = useState(OBSTACLES[0].name);
  const [leaderId, setLeaderId] = useState('');
  const [bonus, setBonus] = useState(0);
  const obstacles = s.travel.destination?.obstacles ?? [];
  const preset = OBSTACLES.find((entry) => entry.name === name) ?? OBSTACLES[0];
  const people = s.characters.filter((c) => E.alive(c) && E.mountWithParty(c) && !c.dying && !c.stable);
  const leader = people.find((person) => person.id === leaderId)?.id ?? people[0]?.id ?? '';
  return <details>
    <summary>Road obstacles{obstacles.length ? ` (${obstacles.filter((obstacle) => !obstacle.resolved).length} open)` : ''}</summary>
    <div className="form-row">
      <Select label="Obstacle" value={name} onChange={setName} options={OBSTACLES.map((entry) => entry.name)} />
      <button onClick={() => dispatch((d, ctx) => E.addObstacle(d, ctx, null, preset))}>Add obstacle</button>
    </div>
    <p className="small muted">{measureText(preset.note)}</p>
    {!!obstacles.length && <>
      <div className="form-row">
        <Select label="Lead character" value={leader} onChange={setLeaderId} options={people.map((person) => ({ value: person.id, label: person.name }))} />
        <Num label="Check bonus" value={bonus} onChange={setBonus} width={3} />
      </div>
      {obstacles.map((obstacle) => <div key={obstacle.id} className="btn-row tight">
        <span>{obstacle.name} · {obstacle.check} DC {obstacle.dc}{obstacle.group ? ' (group)' : ''}</span>
        {obstacle.resolved ? <Pill tone={obstacle.resolved === 'passed' ? 'good' : 'warn'}>{obstacle.resolved}</Pill>
          : <button disabled={!leader || E.waitingForDeadline(s)} onClick={() => dispatch((d, ctx) => E.resolveObstacle(d, ctx, null, obstacle.id, bonus, leader))}>Attempt</button>}
      </div>)}
    </>}
  </details>;
}

function TravelCard() {
  const { measure, measureText } = useUnits();
  const s = useGame();
  const [hours, setHours] = useState(4);
  const [pace, setPace] = useState<Pace>(s.travel.pace);
  const [difficult, setDifficult] = useState(false);
  const [foragers, setForagers] = useState<string[]>(s.travel.foragerIds ?? []);
  const [navigator, setNavigator] = useState<string>(s.travel.navigatorId ?? s.characters.filter((c) => c.kind !== 'mount').sort((a, b) => b.survival - a.survival)[0]?.id ?? '');
  const nav = E.currentNavigationDC(s);
  const [gallop, setGallop] = useState(false);
  const [roadArt, setRoadArt] = useState('');
  const [flying, setFlying] = useState(false);
  const [againstWind, setAgainstWind] = useState(false);
  const [downstream, setDownstream] = useState(false);
  const slow = E.slowTravelers(s);
  const vessels = s.stashes.filter(canTravelAboard);
  const [vesselId, setVesselId] = useState('');
  const vessel = vessels.find((x) => x.id === vesselId);
  const vesselPace = vessel && E.vesselSpeed(s, vessel, { againstWind, downstream });
  const [seeker, setSeeker] = useState(s.characters[0]?.id ?? '');
  const [seekBonus, setSeekBonus] = useState(0);
  const [starBonus, setStarBonus] = useState(0);
  const navChar = s.characters.find((c) => c.id === navigator);
  const roadProjects = s.settings.campArt ? s.artProjects.filter((p) => p.hours < p.requiredHours &&
    (vessel || (pace !== 'fast' && !flying && p.kind === 'song' && p.gp == null)) &&
    p.artistId !== navigator && !foragers.includes(p.artistId) &&
    s.characters.some((c) => c.id === p.artistId && E.canWorkOnProject(c))) : [];
  const artProjectId = roadProjects.some((p) => p.id === roadArt) ? roadArt : '';
  const navHasTools = !!navChar?.inventory.some((i) => NAVIGATOR.test(i.name));
  const hasMap = E.partyHasMapHere(s);
  const stars = E.starsVisible(s);
  const p = PACES[pace];
  const distance = s.travel.destination?.remainingMiles ?? Infinity;
  const miles = Math.min(distance, hours * p.mph * (difficult ? 0.5 : 1));
  const counted = s.travel.hoursToday + hours * (s.place.altitudeFt >= 10000 ? 2 : 1);
  return (
    <Card title="Travel" actions={<button className="small ghost" onClick={() => goTo('storage')}>Manage transport</button>}>
      <div className="form-row">
        <Num label="Hours" value={hours} onChange={(v) => setHours(Math.round(v))} min={1} max={24} />
        <Select
          label="Pace"
          value={pace}
          onChange={setPace}
          options={[
            { value: 'slow', label: `Slow (${measure(PACES.slow.mph, 'mph')})` },
            { value: 'normal', label: `Normal (${measure(PACES.normal.mph, 'mph')})` },
            { value: 'fast', label: `Fast (${measure(PACES.fast.mph, 'mph')})` },
          ]}
        />
        <Toggle checked={difficult} onChange={setDifficult} label="Difficult Terrain (half speed)" />
        {s.characters.some((c) => c.kind === 'mount' && E.mountWithParty(c) && E.alive(c)) && (
          <Toggle checked={gallop} onChange={setGallop} label={s.travel.gallopUsed ? 'Gallop (mounts need a rest first)' : 'Gallop: double distance for 1 hour'} />
        )}
        <Toggle checked={flying} onChange={setFlying} label="Flying, or ignoring Difficult Terrain (Fast pace anywhere)" />
        {vessel && transportMode(vessel) === 'sea' && <Toggle checked={againstWind} onChange={setAgainstWind} label="Sailing into the wind" />}
        {vessel && transportMode(vessel) === 'sea' && <Toggle checked={downstream} onChange={setDownstream} label="Downstream on a river" />}
        {vessels.length > 0 && (
          <Select
            label="Aboard"
            value={vesselId}
            onChange={setVesselId}
            options={[{ value: '', label: 'On foot or mounted' }, ...vessels.map((v) => ({ value: v.id, label: `${v.name} ${v.speedMph == null ? '' : `(${measure(v.speedMph, 'mph')})`}${v.location ? ` · ${v.location}` : ''}` }))]}
          />
        )}
      </div>
      {groundDifficulty(s.place.ground, s.place.goodRoad) && !vesselId && !flying && <p className="small warn-text">The ground ({groundDifficulty(s.place.ground, s.place.goodRoad)}) makes this Difficult Terrain: half speed (table rule).</p>}
      {(s.place.ground?.snowIn ?? 0) > 0 && !groundDifficulty(s.place.ground, s.place.goodRoad) && <p className="small muted">{measure(s.place.ground!.snowIn, 'in')} of snow on the ground (Difficult Terrain at {measure(DEEP_SNOW_IN, 'in')}).</p>}
      {slow.length > 0 && !vesselId && <p className="small warn-text">{slow.join(', ')} {slow.length > 1 ? 'are' : 'is'} at half Speed or less (load or Exhaustion): the party must travel at a Slow pace.</p>}
      {vessel && vesselPace ? <p className="small">About <b>{measure(+Math.min(distance, hours * vesselPace.mph).toFixed(2), 'miles')}</b> aboard {vessel.name}{vesselPace.note ? ` · ${measureText(vesselPace.note)}` : ''}.</p> : <p className="small">
        {measureText(p.note)}. About <b>{measure(+miles.toFixed(1), 'miles')}</b>. {s.travel.hoursToday} travel hour(s) since the last Long Rest
        {s.settings.forcedMarch && counted > 8 && (
          <span className="bad-text">
            {' '}
            · forced march: {counted - Math.max(8, s.travel.hoursToday)} hour(s) past 8, each needing a Con save (DC {11 + Math.max(0, s.travel.hoursToday - 8)}
            {counted - Math.max(8, s.travel.hoursToday) > 1 ? ` to ${10 + (counted - 8)}` : ''}) or 1 Exhaustion level from Forced march
          </span>
        )}
        .
      </p>}
      <div className="form-row">
        <Select
          label="Navigator"
          value={navigator}
          onChange={setNavigator}
          options={[
            { value: '', label: 'Nobody (no check)' },
            ...s.characters.filter((c) => c.kind !== 'mount').map((c) => ({ value: c.id, label: `${c.name} (Survival ${c.survival >= 0 ? '+' : ''}${c.survival})` })),
            ...s.hirelings.filter((h) => h.active && h.role === 'guide').map((h) => ({ value: `h:${h.id}`, label: `${h.name}, hired guide (Survival +${h.bonus})` })),
          ]}
        />
        <span className="small">
          {nav.dc == null ? (
            <span className="muted">Following a road, river or coast: no check needed.</span>
          ) : (
            <>
              Navigation: <b>DC {nav.dc}</b> <span className="muted">({nav.reasons.join(', ')})</span>
            </>
          )}
        </span>
      </div>
      {(navHasTools || hasMap) && nav.dc != null && (
        <div className="btn-row tight">
          {navHasTools && <Toggle checked={!!s.travel.navTools} onChange={(v) => edit((d) => void (d.travel.navTools = v))} label="Navigator uses Navigator's Tools (Advantage if proficient in Survival and the tools)" />}
          {hasMap && <span className="small good-text">The party has a {mapName(s.place.name)}: +5 to Survival checks to find the way here (2024 PHB).</span>}
        </div>
      )}
      {s.travel.lost && (
        <>
          <p className="small bad-text">
            The party is lost: {measure(+s.travel.milesOffCourse.toFixed(1), 'miles')} off course so far. The navigator can try again in {Math.max(0, s.travel.lostRecheckIn)} travel hour(s).{' '}
            <button className="ghost small" onClick={() => dispatch(E.foundTheWay)}>
              Found the way
            </button>
          </p>
          <div className="btn-row tight">
            {stars ? (
              <>
                {navHasTools && (
                  <>
                    <Num label="Wis + tools bonus" value={starBonus} onChange={(v) => setStarBonus(Math.round(v))} width={2} />
                    <button className="small" onClick={() => dispatch((st, cx) => E.stargaze(st, cx, navigator, true, starBonus))}>
                      Stargaze with Navigator&apos;s Tools (DC {STARGAZE_DC}, 10 min)
                    </button>
                  </>
                )}
                {s.settings.improvised && (
                  <button className="small ghost" onClick={() => dispatch((st, cx) => E.stargaze(st, cx, navigator, false, 0))}>
                    Read the stars by eye (Survival DC {IMPROVISED_STARGAZE_DC}, 20 min)
                  </button>
                )}
              </>
            ) : (
              <span className="small muted">A clear night above ground would let the navigator fix the party&apos;s position by the stars.</span>
            )}
          </div>
        </>
      )}
      <div className="field">
        <span className="field-label">Forage along the way (Wisdom (Survival), DC {TERRAIN[s.place.terrain].forageDC}; finds food and water for each day of the trip)</span>
        <div className="chips">
          {s.characters.map((c) => (
            <Toggle
              key={c.id}
              checked={foragers.includes(c.id)}
              onChange={(v) => setForagers(v ? [...foragers, c.id] : foragers.filter((x) => x !== c.id))}
              label={c.name}
            />
          ))}
        </div>
      </div>
      {roadProjects.length > 0 && <Select label="Art during travel" value={artProjectId} onChange={setRoadArt}
        options={[{ value: '', label: 'No project' }, ...roadProjects.map((p) => ({ value: p.id, label: `${p.title} · ${E.charById(s, p.artistId)?.name}` }))]} />}
      <div className="btn-row">
        <button className="primary" disabled={!s.travel.destination || !!s.travel.destination.discovery || E.waitingForDeadline(s)} onClick={() => dispatch((st, c) => E.travel(st, c, { hours: Math.max(1, Math.min(24, hours)), pace, difficult, foragerIds: foragers, navigatorId: navigator || null, gallop, vesselId: vesselId || null, flying, againstWind, downstream, artProjectId }))}>
          Travel up to {Math.max(1, Math.min(24, hours))} h
        </button>
        <button className="ghost" onClick={() => edit((d) => ((d.travel.hoursToday = 0), (d.travel.milesToday = 0)))}>
          Reset travel day
        </button>
      </div>
      <div className="btn-row tight">
        <span className="small">Search or track (DC {TERRAIN[s.place.terrain].searchDC}):</span>
        <Select value={seeker} onChange={setSeeker} options={s.characters.filter((c) => c.kind !== 'mount').map((c) => ({ value: c.id, label: c.name }))} />
        <Num value={seekBonus} onChange={(v) => setSeekBonus(Math.round(v))} width={2} />
        <button className="small" onClick={() => dispatch((st, cx) => E.searchCheck(st, cx, seeker, 'search', seekBonus))}>
          Search (Perception)
        </button>
        <button className="small" onClick={() => dispatch((st, cx) => E.searchCheck(st, cx, seeker, 'track', seekBonus))}>
          Track (Survival)
        </button>
      </div>
      <WaysAround topic={['march', 'lost']} />
      {s.travel.destination && <TravelObstacles />}
    </Card>
  );
}

function MapLine() {
  const s = useGame();
  const pcs = s.characters.filter((c) => c.kind !== 'mount' && E.alive(c));
  const [who, setWho] = useState('');
  const [bonus, setBonus] = useState(0);
  const tooled = pcs.filter((c) => c.inventory.some((i) => CARTOGRAPHER.test(i.name)));
  const whoId = pcs.find((c) => c.id === who)?.id ?? tooled[0]?.id ?? pcs[0]?.id ?? '';
  const hasTools = tooled.some((c) => c.id === whoId);
  const name = mapName(s.travel.destination?.name ?? s.place.name);
  if (E.partyHasMapHere(s)) return <p className="small good-text">The party carries a {name}: +5 to Survival checks to find the way here (2024 PHB).</p>;
  if (!hasTools && !s.settings.improvised) return null;
  return (
    <div className="btn-row tight">
      <Select label="Map maker" value={whoId} onChange={setWho} options={pcs.map((c) => ({ value: c.id, label: `${c.name}${tooled.includes(c) ? " (Cartographer's Tools)" : ''}` }))} />
      <Num label="Wis bonus" value={bonus} onChange={(v) => setBonus(Math.round(v))} width={2} />
      <button className="small" onClick={() => dispatch((st, cx) => E.draftMap(st, cx, whoId, hasTools, bonus))}>
        Draft a {name} ({hasTools ? `Cartographer's Tools, DC ${MAP_DC}, 1 h` : `paper and charcoal, DC ${IMPROVISED_MAP_DC}, 2 h`})
      </button>
    </div>
  );
}

function PlaceCard() {
  const s = useGame();
  const set = (patch: Partial<typeof s.place>) => edit((d) => void (d.place = { ...d.place, ...patch }));
  return (
    <Card
      title="Place"
      actions={
        <button className="ghost" disabled={!!E.committedWeather(s)} onClick={() => dispatch(E.rerollWeather)} title="Roll today’s weather again for the new climate">
          Roll weather for here
        </button>
      }
    >
      <div className="form-row">
        <Text label="Location" value={s.place.name} onChange={(v) => set({ name: v })} wide />
        <Select
          label="Terrain"
          value={s.place.terrain}
          onChange={(v: TerrainType) => set({ terrain: v })}
          options={(Object.keys(TERRAIN) as TerrainType[]).map((k) => ({ value: k, label: TERRAIN[k].label }))}
        />
        <Select label="Danger" value={s.place.danger} onChange={(v: Danger) => set({ danger: v })} options={DANGERS.map((d) => ({ value: d, label: DANGER[d].label }))} />
      </div>
      <p className="small muted">
        {TERRAIN[s.place.terrain].label}: fastest pace {maxPaceFor(s.place.terrain, s.place.goodRoad)}, foraging DC {TERRAIN[s.place.terrain].forageDC}, navigation DC {TERRAIN[s.place.terrain].navigationDC}, search DC{' '}
        {TERRAIN[s.place.terrain].searchDC}, encounters at {TERRAIN[s.place.terrain].encounterDistance}. {DANGER[s.place.danger].label} danger: random encounter check every {DANGER[s.place.danger].travelHours} h while travelling. See the Encounters tab for current odds.
      </p>
      <MapLine />
      <div className="form-row">
        <Select
          label="Climate"
          value={s.place.climate}
          onChange={(v: ClimateId) => set({ climate: v })}
          options={(Object.keys(CLIMATES) as ClimateId[]).map((k) => ({ value: k, label: CLIMATES[k].label }))}
        />
        <MeasureInput unit="ft" label="Altitude" value={s.place.altitudeFt} onChange={(v) => set({ altitudeFt: v })} step={500} width={6} />
        <Select
          label="Shelter"
          value={s.place.shelter}
          onChange={(v: Shelter) => set({ shelter: v, encounterConcealedCave: false })}
          options={[
            { value: 'none', label: 'Open sky' },
            { value: 'tent', label: 'Tents' },
            { value: 'building', label: 'Building / inn' },
            { value: 'cave', label: 'Cave' },
          ]}
        />
      </div>
      <div className="form-row">
        <Toggle checked={s.place.onRoute} onChange={(v) => set({ onRoute: v })} label="Following a road, river or landmark (no navigation check)" />
        <Toggle checked={s.place.goodRoad} onChange={(v) => set({ goodRoad: v })} label="Good road (fastest pace one step faster)" />
        {s.place.terrain !== TERRAIN_FOR_CLIMATE[s.place.climate] && (
          <button className="ghost small" onClick={() => set({ terrain: TERRAIN_FOR_CLIMATE[s.place.climate] })}>
            Typical for {CLIMATES[s.place.climate].label}: {TERRAIN[TERRAIN_FOR_CLIMATE[s.place.climate]].label}
          </button>
        )}
        <Toggle checked={s.place.settlement} onChange={(v) => set({ settlement: v })} label="Town or city (lifestyle covers meals during downtime)" />
        <Toggle checked={s.place.waterSource} onChange={(v) => set({ waterSource: v })} label="Water source nearby" />
        {s.place.waterSource && (
          <Select
            label="Water quality"
            value={s.place.waterQuality}
            onChange={(v: WaterQuality) => set({ waterQuality: v })}
            options={[
              { value: 'clean', label: 'Clean (well, spring, town)' },
              { value: 'questionable', label: 'Questionable (needs purifying)' },
            ]}
          />
        )}
      </div>
    </Card>
  );
}

function RecentLog() {
  const { measureText } = useUnits();
  const s = useGame();
  return (
    <Card title="Recent events" className="span-2">
      <ul className="log">
        {groupLog(s.log.slice(0, 16)).slice(0, 12).map((l) => (
          <li key={l.id} className={`log-${l.tone}`}>
            <span className="muted small">{formatClockText(l.stamp, s.settings.clockFormat)}</span> {formatClockText(measureText(l.text), s.settings.clockFormat)}
            {l.sense && <span className="sense">{measureText(senseText(s, l.charIds ?? [], l.sense))}</span>}
          </li>
        ))}
        {!s.log.length && <li className="muted">Nothing has happened yet. Advance time, travel or rest to begin.</li>}
      </ul>
    </Card>
  );
}
