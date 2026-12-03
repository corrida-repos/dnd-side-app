import { businessScale, facilityBusinessDefaults } from '../rules/bastionBusiness';
import { useState } from 'react';
import { formatDate } from '../rules/calendar';
import { FRANCHISE_RANKS, FRANCHISE_SITE_COSTS, franchiseRank, suggestedFranchiseCost, type Franchise, type FranchiseRank } from '../rules/franchise';
import { fmtGp } from '../rules/money';
import { absNow, alive, bastionBusinessLocation, charById, operatingFranchiseBase, payFranchiseArrears, recordFranchiseWork, startFranchise } from '../state/engine';
import { uid } from '../state/defaults';
import { dispatch, edit, useGame } from '../state/store';
import type { Business } from '../state/types';
import { Num, Select, Text } from './common';

const RANKS = ([1, 2, 3, 4] as const).map((rank) => ({
  value: String(rank), label: `Rank ${rank} (×${FRANCHISE_RANKS[rank]} upkeep)`,
}));
const SITE_OPTIONS = FRANCHISE_SITE_COSTS.map(({ label, gp }) => ({ value: String(gp), label: `${label} · ${fmtGp(gp)}/month` }));

export function FranchiseEnrollment({ business }: { business: Business }) {
  const s = useGame();
  const levels = s.characters.filter((c) => c.kind === 'pc' && !c.sidekick && !c.npcCompanion && alive(c)).map((c) => c.level);
  const [rank, setRank] = useState(String(franchiseRank(levels.reduce((sum, level) => sum + level, 0) / Math.max(1, levels.length))));
  const facility = business.facilitySite && bastionBusinessLocation(s, business.facilitySite)?.facility;
  const scale = businessScale(business.size ?? 'roomy');
  const [cost, setCost] = useState(facility ? facilityBusinessDefaults(facility.name, facility.size).gpPerMonth
    : Math.round(suggestedFranchiseCost(business.kind ?? business.name, business.gpPerDay / scale) * scale * 100) / 100);
  return (
    <details>
      <summary>Operate as a franchise</summary>
      <p className="small">Franchises close at the end of each calendar month, including months with zero workdays. The owner’s purse covers bills and receives profit.</p>
      {business.daysWorked > 0 || business.unpaidGp > 0 ? <p className="small warn-text">Settle the current business period and pay outstanding debt before converting.</p> : (
        <div className="form-row">
          <Select label="Rank" value={rank} onChange={setRank} options={RANKS} />
          <Select label="Headquarters preset" value={SITE_OPTIONS.some((site) => site.value === String(cost)) ? String(cost) : ''} onChange={(v) => { if (v) setCost(Number(v)); }} options={[{ value: '', label: 'Custom' }, ...SITE_OPTIONS]} />
          <Num label="Headquarters baseline" value={cost} onChange={setCost} min={0} step={0.01} suffix="GP/month" />
          <button onClick={() => dispatch((st, ctx) => startFranchise(st, ctx, business.id, Number(rank) as FranchiseRank, cost))}>Start franchise</button>
        </div>
      )}
    </details>
  );
}

export function FranchisePanel({ business, franchise }: { business: Business; franchise: Franchise }) {
  const s = useGame();
  const [worker, setWorker] = useState('');
  const [staffName, setStaffName] = useState('');
  const [siteName, setSiteName] = useState('');
  const [siteCost, setSiteCost] = useState(120);
  const update = (fn: (f: Franchise) => void) => edit((d) => {
    const f = d.businesses.find((b) => b.id === business.id)?.franchise;
    if (f) fn(f);
  });
  const workers = [
    ...s.characters.filter((c) => c.kind !== 'mount' && alive(c)).map((c) => ({ value: c.id, label: c.name })),
    ...s.hirelings.filter((h) => h.active && (h.busyUntil ?? 0) <= absNow(s)).map((h) => ({ value: `h:${h.id}`, label: `${h.name} (hireling)` })),
    ...(franchise.staff ?? []).map((person) => ({ value: `f:${person.id}`, label: `${person.name} (franchise staff)` })),
  ].filter((option) => !s.businesses.some((b) => b.franchise?.work.some((w) => w.day === s.dayIndex && w.workerId === option.value)));
  const workerId = workers.find((w) => w.value === worker)?.value ?? workers[0]?.value ?? '';
  const owner = charById(s, business.ownerId);
  return (
    <>
      <p className="small">Rank {franchise.rank} · {fmtGp(operatingFranchiseBase(s, business))} baseline after rank multiplier · {franchise.work.length} workdays this month. Closes after {formatDate(s.calendar, s.startYear, franchise.nextCloseDay - 1)}.</p>
      <div className="form-row">
        {workerId && <Select label="Worker" value={workerId} options={workers} onChange={setWorker} />}
        <button disabled={!workerId} onClick={() => dispatch((st, ctx) => recordFranchiseWork(st, ctx, business.id, workerId))}>Record today’s work</button>
      </div>
      <p className="small muted">Record a person’s day once they have spent it running the franchise. Each person can contribute once per day. Use days they spent on the franchise alone.</p>
      {franchise.bastionTradeGp != null && <p className="small">{fmtGp(franchise.bastionTradeGp)} from Bastion orders already posted this month.</p>}
      {franchise.lastResult && <p className="small">Last close · {franchise.lastResult}</p>}
      {franchise.complication && <p className="small warn-text">{franchise.complication}</p>}
      {franchise.losingCustomers && <button className="small" onClick={() => update((f) => delete f.losingCustomers)}>Mark customer loss resolved</button>}
      {franchise.arrearsGp > 0 && <p className="small warn-text">
        Arrears {fmtGp(franchise.arrearsGp)} · {franchise.missedPayments} consecutive missed payments.{' '}
        <button disabled={!s.settings.chargeCosts || !owner || owner.gp < franchise.arrearsGp} onClick={() => dispatch((st, ctx) => payFranchiseArrears(st, ctx, business.id))}>Pay arrears</button>
      </p>}
      <details>
        <summary>Franchise staff</summary>
        <p className="small muted">Staff on this roster are paid through the monthly baseline and can record workdays while the party is away.</p>
        <ul className="plain">
          {(franchise.staff ?? []).map((person) => <li key={person.id} className="btn-row tight">
            {person.name}
            <button className="ghost small" onClick={() => update((f) => { f.staff = f.staff?.filter((x) => x.id !== person.id); })}>Remove staff member</button>
          </li>)}
        </ul>
        <div className="form-row">
          <Text label="Staff member" value={staffName} onChange={setStaffName} />
          <button disabled={!staffName.trim()} onClick={() => {
            update((f) => { (f.staff ??= []).push({ id: uid(), name: staffName.trim() }); });
            setStaffName('');
          }}>Add staff member</button>
        </div>
      </details>
      <details>
        <summary>Rank, branches and monthly adjustments</summary>
        <div className="form-row">
          <Select label="Rank" value={String(franchise.rank)} onChange={(rank) => update((f) => { f.rank = Number(rank) as FranchiseRank; })} options={RANKS} />
          <Num label="Net cost adjustment this month" value={franchise.adjustment} onChange={(v) => update((f) => { f.adjustment = v; })} min={-1000} max={1000} suffix="%" />
        </div>
        {franchise.sites.map((site, i) => <div className="form-row" key={site.id}>
          <Text label={i === 0 ? 'Headquarters' : site.facilitySite ? 'Bastion branch' : 'Branch'} value={site.name} onChange={(name) => update((f) => { f.sites[i].name = name; })} />
          <Num label="Baseline" value={site.gp} onChange={(v) => update((f) => { f.sites[i].gp = v; })} min={0} step={0.01} suffix="GP/month" />
          {i > 0 && <button className="ghost small" onClick={() => update((f) => { f.sites = f.sites.filter((x) => x.id !== site.id); })}>Remove branch</button>}
        </div>)}
        <div className="form-row">
          <Text label="New branch name" value={siteName} onChange={setSiteName} />
          <Select label="Site preset" value={SITE_OPTIONS.some((site) => site.value === String(siteCost)) ? String(siteCost) : ''} onChange={(v) => { if (v) setSiteCost(Number(v)); }} options={[{ value: '', label: 'Custom' }, ...SITE_OPTIONS]} />
          <Num label="Branch baseline" value={siteCost} onChange={setSiteCost} min={0} step={0.01} suffix="GP/month" />
          <button disabled={!siteName.trim()} onClick={() => {
            update((f) => { f.sites.push({ id: uid(), name: siteName.trim(), gp: siteCost }); });
            setSiteName('');
          }}>Add branch</button>
        </div>
      </details>
    </>
  );
}
