import { useState } from 'react';
import { BASTION_ENTERPRISES, facilityBusinessDefaults } from '../rules/bastionBusiness';
import { fmtGp } from '../rules/money';
import { businessAtFacility, linkFacilityBusiness } from '../state/engine';
import { dispatch, useGame } from '../state/store';
import type { Bastion, Facility } from '../state/types';
import { BusinessOperations } from './BusinessOperations';
import { Num, Select, Text } from './common';

export function FacilityBusiness({ bastion, facility }: { bastion: Bastion; facility: Facility }) {
  const s = useGame();
  const [selection, setSelection] = useState('');
  const [name, setName] = useState('');
  const [cost, setCost] = useState<number>();
  const defaults = facilityBusinessDefaults(facility.name, facility.size);
  if (!s.settings.runningBusiness || !Object.hasOwn(BASTION_ENTERPRISES, facility.name) || !facility.built || facility.kind !== 'special') return null;
  const site = { bastionId: bastion.id, facilityId: facility.id };
  const linked = businessAtFacility(s, site);
  const prospects = s.businesses.filter((entry) => entry.ownerId === bastion.ownerId && !entry.building && (entry.franchise || !entry.facilitySite));
  const selected = prospects.find((entry) => entry.id === selection);
  const upkeep = cost ?? (selected?.franchise ? defaults.gpPerMonth : defaults.gpPerDay);
  return (
    <details>
      <summary>{linked ? `Business ledger · ${linked.name}` : 'Operate as a business'}</summary>
      {linked ? <>
        <p className="small">Lifetime net {fmtGp(linked.netGp)}. Bastion orders post to the ledger as they pay out or incur costs. Business and franchise rolls credit profit already paid through Bastion orders.</p>
        <BusinessOperations key={linked.id} business={linked} />
      </> : bastion.abandoned ? <p className="small">This Bastion has closed.</p> : <>
        <p className="small">Use this optional adaptation if the facility serves customers. Its Bastion orders continue to work as printed.</p>
        <div className="form-row">
          {prospects.length > 0 && <Select label="Business" value={selected?.id ?? ''} onChange={(id) => { setSelection(id); setCost(undefined); }} options={[
            { value: '', label: 'New business' },
            ...prospects.map((entry) => ({ value: entry.id, label: entry.franchise ? `Add branch to ${entry.name}` : `Link existing ${entry.name}` })),
          ]} />}
          {(!selected || selected.franchise) && <>
            <Text label={selected ? 'Branch name' : 'Business name'} value={name} onChange={setName} placeholder={facility.name} />
            <Num label={selected ? 'Branch baseline' : 'Daily upkeep'} value={upkeep} onChange={setCost} min={0} step={0.01} suffix={selected ? 'GP/month' : 'GP/day'} />
          </>}
          <button className="small" onClick={() => dispatch((st, ctx) => linkFacilityBusiness(st, ctx, site, name, upkeep, selected?.id))}>
            {selected?.franchise ? 'Add franchise branch' : selected ? 'Link business' : 'Create linked business'}
          </button>
        </div>
      </>}
    </details>
  );
}
