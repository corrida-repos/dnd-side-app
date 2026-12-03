import { BUSINESS_FOOTPRINTS } from '../rules/bastionBusiness';
import type { FacilitySize } from '../rules/bastion';
import { useState } from 'react';
import { BUSINESS_DEBT_PENALTY, BUSINESS_MAX_DAYS } from '../rules/business';
import { fmtGp } from '../rules/money';
import * as E from '../state/engine';
import { dispatch, useGame } from '../state/store';
import type { Business } from '../state/types';
import { FranchiseEnrollment, FranchisePanel } from './FranchisePanel';
import { Num, Select } from './common';

export function BusinessOperations({ business: b }: { business: Business }) {
  const s = useGame();
  const [days, setDays] = useState(7);
  const local = E.canRunBusinessHere(s, b);
  const location = b.facilitySite && E.bastionBusinessLocation(s, b.facilitySite);
  return (
    <>
      {b.facilitySite && <p className="small">
        {location ? `${location.bastion.name} · ${location.facility.name}` : 'Former Bastion facility'}
        {b.bastionTradeGp != null && ` · ${fmtGp(b.bastionTradeGp)} in cash flow from Bastion orders`}
      </p>}
      {!b.facilitySite && <Select<FacilitySize> label="Business scale" value={b.size ?? 'roomy'} onChange={(size) => dispatch((st, ctx) => E.resizeBusiness(st, ctx, b.id, size))} options={BUSINESS_FOOTPRINTS} />}
      {b.franchise ? <FranchisePanel business={b} franchise={b.franchise} /> : <>
        <p className="small">
          {b.daysWorked} day(s) worked since the last roll. Roll d100 + {Math.min(BUSINESS_MAX_DAYS, b.daysWorked)} days
          {b.debts > 0 && <> − {b.debts * BUSINESS_DEBT_PENALTY} for unpaid debt ({fmtGp(b.unpaidGp)})</>}.
          {b.lastResult && <span className="muted"> Last result {b.lastResult}.</span>}
        </p>
        <p className="small muted">Weekly profit benchmark {fmtGp(E.weeklyBusinessBenchmark(s, b))}. Commercial income already earned through Bastion orders counts toward the payout.</p>
        {!local && <p className="small muted">Working an ordinary business requires an open facility and its owner on site.</p>}
        <div className="btn-row tight">
          <Num label="Downtime days" value={days} onChange={(v) => setDays(Math.max(1, Math.round(v)))} min={1} width={3} />
          <button className="small" disabled={!local} onClick={() => dispatch((st, ctx) => E.runBusiness(st, ctx, b.id, days))}>Run the business</button>
          <button className="primary small" disabled={b.daysWorked < 1} onClick={() => dispatch((st, ctx) => E.settleBusiness(st, ctx, b.id))}>Roll for the period</button>
          {b.unpaidGp > 0 && <button className="small" onClick={() => dispatch((st, ctx) => E.payBusinessDebts(st, ctx, b.id))}>Pay debts ({fmtGp(b.unpaidGp)})</button>}
        </div>
        {(!b.facilitySite || (location?.facility.built && !location.bastion.abandoned)) && <FranchiseEnrollment business={b} />}
      </>}
    </>
  );
}
