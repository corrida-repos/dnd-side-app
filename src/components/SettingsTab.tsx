import { useRef, useState } from 'react';
import { useGame, dispatch, edit, getState, importState, resetState, startEberron } from '../state/store';
import { parse5eToolsSpells } from '../rules/spells';
import { countReprinted, parse5eToolsBestiary, type Creature } from '../rules/hunting';
import { RECOMMENDED_BESTIARIES } from '../rules/encounters';
import { parse5eToolsItems, parse5eToolsRecipes, parse5eToolsRewards, parse5eToolsSpellClasses } from '../rules/hazards';
import { Card, Num, Select, Toggle, Rule } from './common';
import { log, setCampaignCalendar, setCampaignSetting } from '../state/engine';
import { CALENDARS } from '../rules/calendar';
import { BRELAND, SHARN_START, type BrelishLocality } from '../rules/eberron';
import { goTo } from './nav';
import { DetailCard } from './DetailTiers';

export function SettingsTab() {
  return (
    <div className="grid">
      <CampaignPreferences />
      <CampaignCard />
      <DetailCard />
      <RulesCard />
      <SpellLibraryCard />
      <BestiaryCard />
      <LibrariesCard />
      <SaveCard />
    </div>
  );
}

function CampaignPreferences() {
  const s = useGame();
  return (
    <Card title="Campaign preferences">
      <div className="form-row">
        <Select label="Campaign setting" value={s.setting ?? 'generic'} onChange={(setting) => dispatch((st, ctx) => setCampaignSetting(st, ctx, setting))} options={[
          { value: 'generic', label: 'Generic / homebrew' },
          { value: 'eberron', label: 'Eberron' },
          { value: 'forgotten-realms', label: 'Forgotten Realms' },
        ]} />
        <Select label="Campaign calendar" value={s.calendar.id} onChange={(id) => dispatch((st, ctx) => setCampaignCalendar(st, ctx, id))} options={Object.values(CALENDARS).map(({ id, name }) => ({ value: id, label: name }))} />
        <Select label="Measurement units" value={s.settings.units} onChange={(units) => edit((d) => void (d.settings.units = units))} options={[
          { value: 'metric', label: 'Metric (°C, km, m, kg, L)' },
          { value: 'imperial', label: 'Imperial (°F, mi, ft, lb, gal)' },
        ]} />
        <Select label="Clock format" value={s.settings.clockFormat} onChange={(format) => edit((d) => void (d.settings.clockFormat = format))} options={[
          { value: '24h', label: '24-hour (18:30)' },
          { value: '12h', label: '12-hour (6:30 PM)' },
        ]} />
      </div>
    </Card>
  );
}

function CampaignCard() {
  const [locality, setLocality] = useState<BrelishLocality>(SHARN_START);
  const [year, setYear] = useState(998);
  const [month, setMonth] = useState(0);
  const [day, setDay] = useState(1);
  return (
    <Card title="Start an Eberron campaign">
      <div className="form-row">
        <Select label="Starting place" value={locality} onChange={setLocality} options={(Object.keys(BRELAND) as BrelishLocality[]).map((key) => ({ value: key, label: BRELAND[key].name }))} />
        <Num label="Day" value={day} onChange={(v) => setDay(Math.max(1, Math.min(28, Math.round(v))))} min={1} max={28} width={3} />
        <Select label="Month" value={String(month)} onChange={(v) => setMonth(Number(v))} options={CALENDARS.galifar.months.map((m, index) => ({ value: String(index), label: m.name }))} />
        <Num label="Year" value={year} onChange={(v) => setYear(Math.round(v))} suffix="YK" width={5} />
      </div>
      <button className="primary" onClick={() => {
        if (!confirm('Start a new campaign in this browser? Export your current save first if you want to keep it.')) return;
        startEberron({ locality, year, month, day });
        goTo('overview');
      }}>Start campaign</button>
    </Card>
  );
}

function RulesCard() {
  const s = useGame();
  const set = (k: 'autoRollSaves' | 'noTimepiece' | 'extraCraftHelpers', v: boolean) => edit((d) => void (d.settings[k] = v));
  return (
    <Card title="Rules options">
      <div className="stack tight">
        <Toggle checked={s.settings.autoRollSaves} onChange={(v) => set('autoRollSaves', v)} label="Roll saving throws for me" />
        <Rule>When this is off, saves wait on the Dashboard so players can roll their own dice.</Rule>
        <Toggle checked={s.settings.noTimepiece} onChange={(v) => set('noTimepiece', v)} label="Nobody has a timepiece: show the time as nature's cues" />
        <Rule>The header and the time bar show the part of the day (Dawn, Mid-morning, Dusk and so on) instead of the exact clock. The DM can peek at the exact time under Adventure States → Rest &amp; time. Set the current date and time on the World tab.</Rule>
        <div className="form-row">
          <Num label="Stress removed per Long Rest" value={s.settings.stressPerLongRest} onChange={(v) => edit((d) => void (d.settings.stressPerLongRest = Math.max(0, Math.round(v))))} min={0} width={2} />
          <Num label="Fear removed per Long Rest" value={s.settings.fearPerLongRest} onChange={(v) => edit((d) => void (d.settings.fearPerLongRest = Math.max(0, Math.round(v))))} min={0} width={2} />
        </div>
        <Toggle checked={s.settings.extraCraftHelpers} onChange={(v) => set('extraCraftHelpers', v)} label="Allow more than one helper on a crafting project (normally only one other character can help)" />
        <Select
          label="Lifestyle is paid"
          value={s.settings.lifestylePeriod}
          onChange={(v) => edit((d) => void (d.settings.lifestylePeriod = v))}
          options={[
            { value: 'day', label: 'Every day' },
            { value: 'week', label: 'At the end of each week' },
            { value: 'month', label: 'At the end of each month' },
          ]}
        />
        <Rule>Weekly and monthly bills cover only the days spent in town, and anything owed is settled on leaving.</Rule>
      </div>
    </Card>
  );
}

function SpellLibraryCard() {
  const s = useGame();
  const [text, setText] = useState('');
  const [msg, setMsg] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  const load = (raw: string) => {
    try {
      const spells = parse5eToolsSpells(JSON.parse(raw));
      if (!spells.length) {
        setMsg('No spells found. Expected 5etools format: { "spell": [ { "name", "level", "school", "source" } ] }.');
        return;
      }
      edit((d) => {
        const keyOf = (x: { name: string; source?: string }) => `${x.name}|${x.source ?? ''}`.toLowerCase();
        const have = new Set(d.spellLibrary.map(keyOf));
        const added = spells.filter((x) => !have.has(keyOf(x)));
        d.spellLibrary = [...d.spellLibrary, ...added].sort((a, b) => a.level - b.level || a.name.localeCompare(b.name));
        log(d, `Imported ${added.length} spells into the spell library.`);
      });
      setMsg(`Read ${spells.length} spells.`);
      setText('');
    } catch (e) {
      setMsg(`Couldn't read that JSON: ${(e as Error).message}`);
    }
  };
  return (
    <Card title={`Spell library (${s.spellLibrary.length})`}>
      <Rule>
        Load spell data you have access to, such as a 5etools <code>spells-xphb.json</code> file. Only the name, level, school, source, ritual and concentration tags, casting time and duration are kept, which is enough to time ritual casting. No book text is stored, and the app ships with no
        spell data.
      </Rule>
      <div className="btn-row">
        <input
          ref={fileRef}
          type="file"
          accept=".json,application/json"
          onChange={async (e) => {
            const f = e.target.files?.[0];
            if (f) load(await f.text());
            if (fileRef.current) fileRef.current.value = '';
          }}
        />
      </div>
      <textarea rows={3} value={text} onChange={(e) => setText(e.target.value)} placeholder="…or paste JSON here" />
      <div className="btn-row">
        <button disabled={!text.trim()} onClick={() => load(text)}>
          Import pasted JSON
        </button>
        {s.spellLibrary.length > 0 && (
          <button className="ghost bad" onClick={() => confirm('Empty the spell library? Character spell lists are kept.') && edit((d) => void (d.spellLibrary = []))}>
            Empty library
          </button>
        )}
      </div>
      {msg && <p className="small">{msg}</p>}
    </Card>
  );
}

function BestiaryCard() {
  const s = useGame();
  const [msg, setMsg] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  const load = (files: { name: string; raw: string }[]) => {
    const found: Creature[] = [];
    const notes: string[] = [];
    for (const f of files) {
      try {
        const json = JSON.parse(f.raw);
        const got = parse5eToolsBestiary(json);
        const reprinted = countReprinted(json);
        found.push(...got);
        const forTables = got.filter((x) => x.cr && x.env?.length && !x.flags?.includes('N')).length;
        notes.push(`${f.name}: ${got.length} creatures, ${forTables} usable in encounter tables${reprinted ? `, ${reprinted} skipped as reprinted in a newer book` : ''}${forTables === 0 && got.length ? ' (no environment tags: adventure books usually have none)' : ''}`);
      } catch (e) {
        notes.push(`${f.name}: couldn't read it (${(e as Error).message})`);
      }
    }
    if (found.length) {
      edit((d) => {
        const keyOf = (x: { name: string; source?: string }) => `${x.name}|${x.source ?? ''}`.toLowerCase();
        // Re-importing refreshes entries saved before Challenge Ratings and environments were kept.
        const fresh = new Map(found.map((x) => [keyOf(x), x]));
        const have = new Set(d.bestiary.map(keyOf));
        const added = [...fresh.values()].filter((x) => !have.has(keyOf(x)));
        d.bestiary = [...d.bestiary.map((x) => fresh.get(keyOf(x)) ?? x), ...added].sort((a, b) => a.name.localeCompare(b.name));
        log(d, `Imported ${added.length} new creatures into the bestiary from ${files.length} file${files.length === 1 ? '' : 's'}.`);
      });
    }
    setMsg(notes.length ? notes.join(' · ') : 'No creatures found. Expected 5etools format: { "monster": [ { "name", "size", "type", "source" } ] }.');
  };
  const sources = [...new Set(s.bestiary.map((c) => c.source ?? '?'))].sort();
  return (
    <Card title={`Bestiary for hunting and encounters (${s.bestiary.length})`}>
      <Rule>
        Load 5etools bestiary files you have access to (several at once is fine) to hunt any creature from them on the Camp tab and add them to the random encounter tables on the Encounters tab. Only the name, size, creature
        type, source, Challenge Rating, environments, alignment and a few flags (legendary, named, swims, flies) are kept. Entries replaced by a newer printing, and named individuals, stay out of the encounter tables.
      </Rule>
      <BookAdvice />
      <input
        ref={fileRef}
        type="file"
        multiple
        accept=".json,application/json"
        onChange={async (e) => {
          const list = [...(e.target.files ?? [])];
          if (list.length) load(await Promise.all(list.map(async (f) => ({ name: f.name, raw: await f.text() }))));
          if (fileRef.current) fileRef.current.value = '';
        }}
      />
      {s.bestiary.length > 0 && (
        <>
          <p className="small muted">Loaded from: {sources.join(', ')}.</p>
          <div className="btn-row">
            <button className="ghost bad" onClick={() => confirm('Empty the bestiary?') && edit((d) => void (d.bestiary = []))}>
              Empty bestiary
            </button>
          </div>
        </>
      )}
      {msg && <p className="small">{msg}</p>}
    </Card>
  );
}

/** Which 5etools bestiary files are worth loading for random encounters. */
export function BookAdvice() {
  return (
    <details className="small">
      <summary>Which bestiary files help the encounter tables?</summary>
      <ul className="plain">
        {RECOMMENDED_BESTIARIES.map((b) => (
          <li key={b.file}>
            <strong>{b.kind === 'core' ? '★ ' : b.kind === 'skip' ? '✕ ' : '◇ '}</strong>
            <code>{b.file}</code> {b.name}: {b.why}
          </li>
        ))}
      </ul>
    </details>
  );
}

function LibrariesCard() {
  const s = useGame();
  const [msg, setMsg] = useState('');
  const load = async (f: File | undefined, kind: 'items' | 'classes' | 'gifts' | 'recipes') => {
    if (!f) return;
    try {
      const json = JSON.parse(await f.text());
      if (kind === 'items') {
        const items = parse5eToolsItems(json);
        edit((d) => void (d.itemLibrary = items));
        setMsg(`Loaded ${items.length} magic items.`);
      } else if (kind === 'classes') {
        const map = parse5eToolsSpellClasses(json);
        edit((d) => void (d.spellClasses = map));
        setMsg(`Loaded class lists for ${Object.keys(map).length} spells.`);
      } else if (kind === 'gifts') {
        const g = parse5eToolsRewards(json);
        edit((d) => void (d.giftLibrary = g));
        setMsg(`Loaded ${g.length} supernatural gifts.`);
      } else {
        const r = parse5eToolsRecipes(json);
        edit((d) => void (d.recipeNames = r));
        setMsg(`Loaded ${r.length} recipe names.`);
      }
    } catch (e) {
      setMsg(`Couldn't read that file: ${(e as Error).message}`);
    }
  };
  const row = (label: string, file: string, kind: 'items' | 'classes' | 'gifts' | 'recipes', count: number) => (
    <div className="armor-row">
      <span className="small">
        <b>{label}</b> <span className="muted">({file}) · {count ? `${count} loaded` : 'not loaded'}</span>
      </span>
      <input type="file" accept=".json,application/json" onChange={(e) => (load(e.target.files?.[0], kind), (e.target.value = ''))} />
    </div>
  );
  return (
    <Card title="More 5etools libraries (optional)">
      {row('Magic items', 'items.json', 'items', s.itemLibrary.length)}
      {row('Spell class lists', 'generated/gendata-spell-source-lookup.json', 'classes', Object.keys(s.spellClasses).length)}
      {row('Supernatural gifts', 'rewards.json', 'gifts', s.giftLibrary.length)}
      {row('Recipes', 'recipes.json', 'recipes', s.recipeNames.length)}
      {msg && <p className="small">{msg}</p>}
      <Rule>Only names and numbers are kept: rarity, attunement, charges and recharge for magic items; which classes get each spell; gift names and types; dish names. No rules text is stored.</Rule>
    </Card>
  );
}

function SaveCard() {
  const fileRef = useRef<HTMLInputElement>(null);
  const [msg, setMsg] = useState('');
  return (
    <Card title="Save data">
      <Rule>Everything is saved in this browser automatically. Export a file to back it up or move it to another device.</Rule>
      <div className="btn-row">
        <button
          onClick={() => {
            const blob = new Blob([JSON.stringify(getState(), null, 2)], { type: 'application/json' });
            const a = document.createElement('a');
            a.href = URL.createObjectURL(blob);
            a.download = `dnd-life-manager-${new Date().toISOString().slice(0, 10)}.json`;
            a.click();
            URL.revokeObjectURL(a.href);
          }}
        >
          Export save
        </button>
        <button onClick={() => fileRef.current?.click()}>Import save</button>
        <input
          ref={fileRef}
          type="file"
          accept=".json,application/json"
          hidden
          onChange={async (e) => {
            const f = e.target.files?.[0];
            if (!f) return;
            try {
              setMsg(importState(JSON.parse(await f.text())) ? 'Save loaded.' : "That file doesn't look like a D&D Life Manager save.");
            } catch {
              setMsg("Couldn't read that file.");
            }
            e.target.value = '';
          }}
        />
        <button className="bad" onClick={() => confirm('Erase everything and start over?') && resetState()}>
          Start over
        </button>
      </div>
      {msg && <p className="small">{msg}</p>}
    </Card>
  );
}
