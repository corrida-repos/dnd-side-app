import { formatMeasurement, formatMeasurementText } from './rules/units';
import { useEffect, useRef, useState } from 'react';
import { useGame, getState, undo, undoLabel, useVersion } from './state/store';
import { attentionItems } from './components/attention';
import * as E from './state/engine';
import { formatClock, formatDate, formatDuration } from './rules/calendar';
import { weatherSummary, CLIMATES } from './rules/weather';
import { readSky } from './rules/skyclock';
import { Overview } from './components/Overview';
import { AdventureStatesTab, adventureSectionAlias, type AdventureSection } from './components/AdventureStatesTab';
import { PlayerTodosTab } from './components/PlayerTodos';
import { EffectsTab } from './components/EffectsTab';
import { WorldTab } from './components/WorldTab';
import { LogTab } from './components/LogTab';
import { SettingsTab } from './components/SettingsTab';
import { WaysTab } from './components/WaysAround';
import { onGoTo } from './components/nav';
import { JumpBar } from './components/JumpBar';
import { CharactersTab } from './components/CharactersTab';
import { IncomingDdbReview } from './components/DdbImport';
import { butlerParticipantExclusions, listenForButlerTransfer } from './components/butlerTransfer';
import { parseDdbImport, type DdbImportPreview } from './rules/ddb';
import { parseTacticalResult, type TacticalResult } from './rules/butler';
import { IncomingButlerResult } from './components/ButlerHandoff';
import { SHEET_ALIASES, setSection } from './components/focus';

const TABS = [
  { id: 'overview', label: 'Dashboard', el: Overview },
  { id: 'adventure', label: 'Adventure States', el: AdventureStatesTab },
  { id: 'effects', label: 'Effects & Ailments', el: EffectsTab },
  { id: 'todos', label: 'Player checklists', el: PlayerTodosTab },
  { id: 'party', label: 'Characters', el: CharactersTab },
  { id: 'world', label: 'World', el: WorldTab },
  { id: 'log', label: 'Chronicle', el: LogTab },
  { id: 'ways', label: 'Ways Around', el: WaysTab },
  { id: 'settings', label: 'Settings', el: SettingsTab },
] as const;

type TabId = (typeof TABS)[number]['id'];

/** Tabs grouped the way a session runs: at the table, the party, between adventures, the wider world. */
const SECTIONS: { id: string; label: string; key: string; tabs: TabId[] }[] = [
  { id: 'table', label: 'At the table', key: '1', tabs: ['overview', 'adventure', 'effects'] },
  { id: 'party', label: 'Party', key: '2', tabs: ['todos', 'party'] },
  { id: 'world', label: 'World', key: '3', tabs: ['world', 'log', 'ways', 'settings'] },
];
const sectionOf = (t: TabId) => SECTIONS.find((x) => x.tabs.includes(t))!;

function readTab(): TabId {
  try {
    const t = localStorage.getItem('wayfarers-ledger:tab');
    if (t && adventureSectionAlias(t)) return 'adventure';
    if (t && TABS.some((x) => x.id === t)) return t as TabId;
    if (t && t in SHEET_ALIASES) {
      setSection(SHEET_ALIASES[t]);
      return 'party';
    }
  } catch {
    /* ignore */
  }
  return 'overview';
}

const typing = (e: KeyboardEvent) => {
  const el = e.target as HTMLElement | null;
  return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable);
};

/** Always-visible clock, Undo, and items needing attention. */
function DmBar({ onAttention }: { onAttention: () => void }) {
  const s = useGame();
  useVersion();
  const label = undoLabel();
  const items = attentionItems(s);
  const urgent = items.some((i) => i.tone === 'bad');
  return (
    <div className="dm-bar" role="toolbar" aria-label="Time and quick actions">
      <span className="dm-clock">
        <b>{s.settings.noTimepiece ? readSky(s.minutes % 1440, E.seasonOf(s), s.weather, !!CLIMATES[s.weather.climate].noWeather).phase : formatClock(s.minutes, s.settings.clockFormat)}</b>
      </span>
      <button className="small ghost" disabled={!label} onClick={undo} title={label ? `Undo: ${formatMeasurementText(label, s.settings.units)}` : 'Nothing to undo'}>
        ↶ Undo
      </button>
      <button className={`small attention-btn ${items.length ? (urgent ? 'bad' : 'warn') : ''}`} onClick={onAttention} title="What needs your attention">
        {items.length ? `⚑ ${items.length} to handle` : '✓ All clear'}
      </button>
    </div>
  );
}

export function App() {
  const s = useGame();
  const [tab, setTab] = useState<TabId>(readTab);
  const [adventureRequest, setAdventureRequest] = useState<{ section: AdventureSection }>();
  const [ddbTransfer, setDdbTransfer] = useState<{ id: string; preview: DdbImportPreview }>();
  const [butlerResult, setButlerResult] = useState<TacticalResult>();
  const [butlerLinked, setButlerLinked] = useState(false);
  useEffect(() => {
    const automaticCampaigns = new Map<number, number>();
    return listenForButlerTransfer((id, payload, automatic) => {
      let campaign = payload.data;
      if (payload.kind === 'result') {
        if (typeof payload.data !== 'string') throw new Error('Invalid encounter result.');
        const result = parseTacticalResult(payload.data);
        const state = getState();
        if (state.tacticalEncounter?.id === result.encounterId && !state.appliedTacticalResults?.includes(result.id)) {
          setDdbTransfer(undefined);
          setButlerResult(result);
          window.scrollTo(0, 0);
          return;
        }
        if (!payload.campaign) return;
        campaign = payload.campaign;
      }
      const preview = parseDdbImport(campaign);
      if (preview.campaign === undefined || preview.campaignId === undefined || preview.fetchedAt === undefined) {
        throw new Error('The handoff needs a dated campaign export. Refresh the campaign in Butler.');
      }
      if (automatic) {
        if (getState().tacticalEncounter || (automaticCampaigns.get(preview.campaignId) ?? -Infinity) >= preview.fetchedAt) return;
        automaticCampaigns.set(preview.campaignId, preview.fetchedAt);
      }
      setDdbTransfer({ id: automatic ? `${id}:${preview.campaignId}:${preview.fetchedAt}` : id, preview });
      window.scrollTo(0, 0);
    }, () => {
      const encounter = getState().tacticalEncounter;
      if (!encounter) return;
      const excluded = butlerParticipantExclusions(encounter.id);
      const participants = encounter.participants.filter((p) => !excluded.includes(p.id));
      if (participants.length) return { id: encounter.id, json: JSON.stringify({ ...encounter, participants }) };
    }, setButlerLinked);
  }, []);
  useEffect(
    () =>
      onGoTo((t) => {
        // The Characters tab took in Gear & Resources and Spells & Morning: their old names open those sections.
        if (t in SHEET_ALIASES) {
          setSection(SHEET_ALIASES[t]);
          t = 'party';
        }
        const adventureSection = adventureSectionAlias(t);
        if (adventureSection) {
          setAdventureRequest({ section: adventureSection });
          t = 'adventure';
        }
        if (TABS.some((x) => x.id === t)) {
          setTab(t as TabId);
          window.scrollTo(0, 0);
        }
      }),
    [],
  );
  useEffect(() => {
    try {
      localStorage.setItem('wayfarers-ledger:tab', tab);
    } catch {
      /* ignore */
    }
  }, [tab]);
  const mainRef = useRef<HTMLElement>(null);
  const t = E.tempNow(s);
  const Active = TABS.find((x) => x.id === tab)!.el;
  const section = sectionOf(tab);
  const [lastInSection, setLastInSection] = useState<Record<string, TabId>>({});
  useEffect(() => setLastInSection((m) => ({ ...m, [section.id]: tab })), [tab, section.id]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (typing(e)) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        undo();
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const sec = SECTIONS.find((x) => x.key === e.key);
      if (sec) setTab(lastInSection[sec.id] ?? sec.tabs[0]);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [lastInSection]);
  const pending = s.pending.length;
  const restWait = E.minutesUntilLongRest(s);
  const now = E.absNow(s);
  const nextEffect = [...s.effects].filter((e) => e.endsAt != null).sort((a, b) => a.endsAt! - b.endsAt!)[0];
  const debuffed = s.characters.filter((c) => c.exhaustion > 0 || c.sick || c.dying || c.stable || (c.poisonedUntil != null && c.poisonedUntil > now)).length;
  const danger = s.characters.filter((c) => c.exhaustion >= 3).length;
  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <span className="brand-mark">🎲</span>
          <span>
            <b>D&amp;D Life Manager</b>
            <small>{s.place.name}</small>
          </span>
        </div>
        <div className="status">
          {butlerLinked && <span className="status-item good-text">Butler linked</span>}
          <span className="status-item">{formatDate(s.calendar, s.startYear, s.dayIndex)}</span>
          <span className={`status-item ${t <= 0 ? 'cold' : t >= 100 ? 'hot' : ''}`}>
            <b>{formatMeasurement(t, '°F', s.settings.units)}</b> {weatherSummary(s.weather, t)}
          </span>
          {s.fire.lit && <span className="status-item good-text">🔥 {s.fire.fuelHours} h</span>}
          {nextEffect && (
            <button className="status-item status-link" onClick={() => setTab('effects')} title="Soonest-ending effect">
              {nextEffect.kind === 'light' ? '🕯' : '✨'} {nextEffect.name} {formatDuration(Math.max(0, nextEffect.endsAt! - now))}
            </button>
          )}
          <span className={`status-item hide-phone ${restWait ? '' : 'good-text'}`} title="Only one Long Rest per 24 hours">
            🛏 {restWait ? `Long Rest in ${formatDuration(restWait)}` : 'Long Rest ready'}
          </span>
          {danger > 0 && <span className="status-item bad-text hide-phone">⚠ {danger} badly exhausted</span>}
          {debuffed > 0 && (
            <button className="status-item status-link bad-text hide-phone" onClick={() => setTab('overview')} title="See the Party status table on the Dashboard">
              ⚕ {debuffed} with debuffs
            </button>
          )}
        </div>
      </header>
      <DmBar
        onAttention={() => {
          setTab('overview');
          window.scrollTo(0, 0);
        }}
      />
      <nav className="sections" aria-label="Sections">
        {SECTIONS.map((x) => (
          <button key={x.id} className={section.id === x.id ? 'active' : ''} onClick={() => setTab(lastInSection[x.id] ?? x.tabs[0])} title={`Shortcut: ${x.key}`}>
            {x.label}
          </button>
        ))}
      </nav>
      <nav className="tabs" role="tablist">
        {section.tabs.map((id) => {
          const x = TABS.find((t) => t.id === id)!;
          return (
            <button key={x.id} role="tab" aria-selected={tab === x.id} className={tab === x.id ? 'active' : ''} onClick={() => setTab(x.id)}>
              {x.label}
              {x.id === 'overview' && pending > 0 && <span className="badge">{pending}</span>}
            </button>
          );
        })}
      </nav>
      {tab !== 'ways' && <JumpBar root={mainRef} tab={tab} />}
      <main ref={mainRef}>
        {butlerResult && <IncomingButlerResult result={butlerResult} onDismiss={() => setButlerResult(undefined)} />}
        {ddbTransfer && <IncomingDdbReview key={ddbTransfer.id} preview={ddbTransfer.preview} onDismiss={() => setDdbTransfer(undefined)} />}
        {s.tacticalEncounter && tab !== 'adventure' && <div className="btn-row">
          <button onClick={() => { setAdventureRequest({ section: 'combat' }); setTab('adventure'); }}>Review encounter · {s.tacticalEncounter.title}</button>
        </div>}
        {tab === 'adventure' ? <AdventureStatesTab requested={adventureRequest} /> : <Active />}
      </main>
      <footer className="foot muted small">
        Rules follow the 2024 Player&apos;s Handbook and Dungeon Master&apos;s Guide. Includes material from the System Reference Document 5.2 by Wizards of the Coast LLC, under the{' '}
        <a href="https://creativecommons.org/licenses/by/4.0/legalcode" target="_blank" rel="noreferrer">
          CC BY 4.0
        </a>{' '}
        license. Random encounter tables also list creatures from other Dungeons &amp; Dragons books by name and Challenge Rating only, as a reference for owners of those books. Not affiliated with Wizards of the Coast or 5etools.
      </footer>
    </div>
  );
}
