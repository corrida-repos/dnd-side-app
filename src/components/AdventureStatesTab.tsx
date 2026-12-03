import { useEffect, useState } from 'react';
import { ADVENTURE_STATES, adventureStateOf } from '../state/adventureState';
import { useGame } from '../state/store';
import type { AdventureState } from '../state/types';
import { AdventureStateCard } from './AdventureState';
import { AdventureTime } from './AdventureTime';
import { BastionTab } from './BastionTab';
import { ButlerHandoff } from './ButlerHandoff';
import { CampTab, CampSupplies } from './CampTab';
import { DowntimeTab } from './DowntimeTab';
import { DungeoneeringTab } from './DungeoneeringTab';
import { BreathCard, HazardCard } from './EffectsTab';
import { EncountersTab } from './EncountersTab';
import { focusOn } from './focus';
import { AfterTheFight } from './GearTab';
import { MoneyTab } from './MoneyTab';
import { ClockCard, TravelTab, WeatherCard } from './Overview';
import { PartyJobsCard } from './PartyJobs';
import { StorageTab } from './StorageTab';
import { Card } from './common';

export const ADVENTURE_SECTIONS = {
  travel: 'Travel & navigation', dungeon: 'Dungeon exploration', camp: 'Camp & survival',
  combat: 'Combat handoff', supplies: 'Food & water', encounters: 'Encounter tables', rest: 'Rest & time',
  hazards: 'Environmental hazards', weather: 'Weather', money: 'Town & services',
  downtime: 'Downtime & businesses', bastions: 'Bastions', storage: 'Transport & storage',
} as const;

export type AdventureSection = keyof typeof ADVENTURE_SECTIONS;

export const STATE_ACTIONS: Record<AdventureState, readonly AdventureSection[]> = {
  travel: ['travel', 'encounters', 'supplies', 'hazards', 'storage', 'weather', 'bastions'],
  dungeoneering: ['dungeon', 'encounters', 'rest', 'supplies', 'hazards', 'bastions'],
  nature: ['camp', 'rest', 'hazards', 'encounters', 'storage', 'weather', 'bastions'],
  town: ['money', 'downtime', 'rest', 'bastions', 'storage', 'weather'],
  combat: ['combat'],
};

export function adventureSectionAlias(tab: string): AdventureSection | undefined {
  return Object.hasOwn(ADVENTURE_SECTIONS, tab) ? tab as AdventureSection : undefined;
}

export function AdventureStatesTab({ requested }: { requested?: { section: AdventureSection } }) {
  const s = useGame();
  const state = adventureStateOf(s);
  const available = STATE_ACTIONS[state];
  const [picked, setPicked] = useState<AdventureSection | undefined>(requested?.section);
  useEffect(() => {
    if (requested) setPicked(requested.section);
  }, [requested]);
  const active = picked && available.includes(picked) ? picked : available[0];
  const sectionUnavailable = requested && !available.includes(requested.section) && picked === requested.section;
  return (
    <div className="stack">
      <AdventureStateCard />
      <nav className="focus-bar" aria-label="Actions for this adventure state">
        {available.map((section) => <button key={section} aria-pressed={section === active} className={section === active ? 'active' : ''} onClick={() => setPicked(section)}>{ADVENTURE_SECTIONS[section]}</button>)}
      </nav>
      {sectionUnavailable && <p className="small muted">{ADVENTURE_SECTIONS[requested.section]} is unavailable in {ADVENTURE_STATES[state]}. Select a different adventure state to use it.</p>}
      <AdventureActions state={state} section={active} />
    </div>
  );
}

function AdventureActions({ state, section }: { state: AdventureState; section: AdventureSection }) {
  switch (section) {
    case 'travel': return <TravelTab />;
    case 'dungeon': return <DungeoneeringTab />;
    case 'camp': return <><CampTab /><div className="grid"><PartyJobsCard /></div></>;
    case 'supplies': return <CampSupplies />;
    case 'encounters': return <EncountersTab key={state} activity={state === 'travel' ? 'travel' : state === 'dungeoneering' ? 'explore' : 'camp'} />;
    case 'rest': return <div className="grid"><AdventureTime dungeon={state === 'dungeoneering'} /><ClockCard sky={state !== 'dungeoneering'} /></div>;
    case 'hazards': return <div className="grid"><HazardCard /><BreathCard /></div>;
    case 'weather': return <div className="grid"><WeatherCard /></div>;
    case 'money': return <MoneyTab />;
    case 'downtime': return <DowntimeTab />;
    case 'bastions': return <BastionTab />;
    case 'storage': return <StorageTab />;
    case 'combat': return <div className="grid">
      <ButlerHandoff />
      <Card title="Combat records">
        <p>Resolve the fight at the table or in your combat tool. Record HP, conditions, and resources here.</p>
        <button className="small" onClick={() => focusOn('all', 'gear')}>Open HP and resources</button>
      </Card>
      <AfterTheFight />
    </div>;
  }
}
