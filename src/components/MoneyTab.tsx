import { MeasureInput, useUnits } from './Measurements';
import { MapCommissionsCard } from './MapCommissionsCard';
import { ArtMarketCard } from './ArtCard';
import { GALIFAR_COINS } from '../rules/eberron';
import { NpcProfile } from './NpcProfile';
import { useState } from 'react';
import { DuesCard } from './LifeCards';
import { useGame, dispatch, edit } from '../state/store';
import * as E from '../state/engine';
import { fmtGp, HIRELING_WAGE, LIFESTYLE_GP, LIFESTYLE_LABEL, MEAL_GP, MEALS_PER_DAY, MOUNT_PRESETS, FEED_GP_PER_DAY, type Lifestyle } from '../rules/money';

type Tier = Exclude<Lifestyle, 'wretched'>;
import { foodNeedLb, WATER_GAL_PER_DAY } from '../rules/survival';
import { Card, Num, Pill, Select, Text, Toggle, Rule } from './common';
import { useGate } from './gate';
import { HIRELING_ROLES, MESSENGER_GP_PER_MILE, type HirelingRole } from '../rules/hirelings';
import { coinCount, DENOMS, purseValue, type Denom } from '../rules/coins';
import type { Hireling } from '../state/types';
import { TARGET_SPELLS } from '../rules/components';
import { PATRONS } from '../rules/patrons';
import { CREDITOR_LABEL, DUE_DAYS, ESCALATION, LENIENT_GP, WEEKLY_INTEREST, type CreditorKind } from '../rules/debts';
import { ITEM_PRICES } from '../rules/itemPrices';
import { valueUnknown, inStock, priceOf, RENOWN_DISCOUNT, saleRate, STOCK_LIMIT } from '../rules/shop';
import { COMMON_SPELL_REQUESTS, PASSAGE, SPELL_SERVICES, spellServiceAvailable, type Settlement } from '../rules/services';
import { WaysAround } from './WaysAround';
import { TownCard } from './TownCard';
import { ROLE_LABEL, SIDEKICK_CLASS_LABEL, SIDEKICK_FEATURES, SIDEKICK_KIND_IDS, SIDEKICK_KINDS, SIDEKICK_WAGE_GP, sidekickLevelFor, type SidekickKind } from '../rules/sidekicks';
import { innPrices, SETTLEMENT_SIZE, townSells, townSpecials } from '../rules/settlements';
import { SADDLE_LABEL, STABLING_GP_PER_DAY, needsExoticSaddle, type Saddle } from '../rules/gear';

export function MoneyTab() {
  const s = useGame();
  const gate = useGate([{ name: 'Taxes, tithes and dues', idle: !s.settings.duesAndTaxes && !(s.dues ?? []).length }]);
  return (
    <div className="grid">
      <PurseCard />
      <TownCard />
      <MapCommissionsCard offers />
      <ArtMarketCard />
      <HirelingsCard />
      <SidekickCard />
      <LoyaltyCard />
      <MountsCard />
      <ShopCard />
      <DebtsCard />
      {gate.show('Taxes, tithes and dues') && <DuesCard />}
      <ServicesCard />
    </div>
  );
}

function PurseCard() {
  const { measure } = useUnits();
  const s = useGame();
  const pcs = s.characters.filter((c) => c.kind !== 'mount');
  const [amt, setAmt] = useState(10);
  const [reason, setReason] = useState('');
  const downtime = E.inDowntime(s);
  const daily = downtime ? pcs.reduce((a, c) => a + LIFESTYLE_GP[c.lifestyle], 0) : 0;
  const wages = s.hirelings.filter((h) => h.active).reduce((a, h) => a + h.wageGp, 0);
  return (
    <Card title="Gold and lifestyle" className="span-2">
      <div className="form-row">
        <Toggle checked={s.place.settlement} onChange={(v) => edit((d) => void (d.place.settlement = v))} label={`In a town or city (${s.place.name})`} />
        {!s.settings.chargeCosts && <Pill tone="warn">Charging costs is off in Settings</Pill>}
      </div>
      {s.place.settlement && (
        <div className="btn-row tight">
          <span className="small">In town:</span>
          <button className={`small ${downtime ? 'primary' : 'ghost'}`} onClick={() => dispatch((st, cx) => E.setTownMode(st, cx, 'downtime'))}>
            Downtime: lifestyle covers lodging and meals
          </button>
          <button className={`small ${!downtime ? 'primary' : 'ghost'}`} onClick={() => dispatch((st, cx) => E.setTownMode(st, cx, 'active'))}>
            Day to day: buy meals and rooms
          </button>
        </div>
      )}
      {s.place.settlement && !downtime && <TownDayToDay />}
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Who</th>
              <th>{s.setting === 'eberron' ? `Coins (${[GALIFAR_COINS.pp, GALIFAR_COINS.gp, GALIFAR_COINS.ep, GALIFAR_COINS.sp, GALIFAR_COINS.cp].join(' · ')})` : 'Coins (pp · gp · ep · sp · cp)'}</th>
              <th>Lifestyle</th>
              <th>Per day</th>
            </tr>
          </thead>
          <tbody>
            {pcs.map((c) => (
              <tr key={c.id}>
                <td>
                  <b>{c.name}</b>
                </td>
                <td className={c.gp < 0 ? 'bad-text' : ''}>
                  <span className="purse">
                    {DENOMS.map((dn) => (
                      <Num key={dn} value={c.purse[dn]} onChange={(v) => dispatch((st, cx) => E.setPurse(st, cx, c.id, { ...c.purse, [dn]: Math.max(0, Math.round(v)) }))} min={0} suffix={dn} width={3} />
                    ))}
                  </span>
                  <div className="small">
                    Worth {fmtGp(purseValue(c.purse))}
                    {c.gp < purseValue(c.purse) - 0.001 && <span className="bad-text"> · owes {fmtGp(purseValue(c.purse) - c.gp)}</span>}
                    {s.settings.coinWeight && <span className="muted"> · {measure(Math.round((coinCount(c.purse) / 50) * 10) / 10, 'lb')} of coins</span>}
                  </div>
                </td>
                <td>
                  <Select
                    value={c.lifestyle}
                    onChange={(v: Lifestyle) => edit((d) => void (d.characters.find((x) => x.id === c.id)!.lifestyle = v))}
                    options={(Object.keys(LIFESTYLE_LABEL) as Lifestyle[]).map((k) => ({ value: k, label: `${LIFESTYLE_LABEL[k]} (${fmtGp(LIFESTYLE_GP[k])})` }))}
                  />
                </td>
                <td className="small">{downtime ? fmtGp(LIFESTYLE_GP[c.lifestyle]) : <span className="muted">{s.place.settlement ? 'only in downtime' : 'only in town'}</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="small">
        Daily costs right now: {fmtGp(daily)} lifestyle + {fmtGp(wages)} wages, charged at midnight.
      </p>
      <div className="btn-row">
        <Num value={amt} onChange={setAmt} min={0} suffix="GP" width={6} />
        <Text value={reason} onChange={setReason} placeholder="What for (optional)" />
        {pcs.map((c) => (
          <span key={c.id} className="inline-group">
            <span className="small">{c.name}:</span>
            <button className="small good" onClick={() => dispatch((st, cx) => E.adjustGold(st, cx, c.id, amt, reason))}>
              +
            </button>
            <button className="small bad" onClick={() => dispatch((st, cx) => E.adjustGold(st, cx, c.id, -amt, reason))}>
              −
            </button>
          </span>
        ))}
      </div>
      <ExchangeRow />
      <Rule>
        Lifestyle expenses are for downtime (2024 PHB): they cover lodging, meals and upkeep, charged every midnight, and everything except Wretched keeps everyone fed. Lifestyle per day: Wretched free, Squalid 1 SP, Poor 2 SP,
        Modest 1 GP, Comfortable 2 GP, Wealthy 4 GP, Aristocratic 10 GP. Playing day to day in town, there&apos;s no lifestyle charge: buy meals and rent rooms as you go, or live off rations. Working on a downtime project in town
        switches to downtime, and leaving town switches back. Crafting materials and Bastion construction are charged when the work starts.
      </Rule>
      <WaysAround topic={'lifestyle'} />
    </Card>
  );
}

/** Day-to-day play in town: rent rooms and buy meals at 2024 PHB prices. */
function TownDayToDay() {
  const s = useGame();
  const pcs = s.characters.filter((c) => c.kind !== 'mount' && E.alive(c));
  const [who, setWho] = useState<string[]>([]);
  const [room, setRoom] = useState<Tier>('modest');
  const [nights, setNights] = useState(1);
  const [meal, setMeal] = useState<Tier>('modest');
  const ids = who.length ? who.filter((id) => pcs.some((c) => c.id === id)) : pcs.map((c) => c.id);
  const [innId, setInnId] = useState('');
  const inns = E.townProviders(s, ['inn']);
  const inn = inns.find((b) => b.id === innId) ?? inns[0];
  const roomPrices = innPrices(inn);
  const canRent = E.localServiceAvailable(s, ['inn']);
  const canEat = E.localServiceAvailable(s, ['inn', 'tavern']);
  const tiers = Object.keys(roomPrices) as Tier[];
  return (
    <div className="decision">
      <div className="chips">
        {pcs.map((c) => (
          <Toggle key={c.id} checked={ids.includes(c.id)} onChange={(v) => setWho(v ? [...ids, c.id] : ids.filter((x) => x !== c.id))} label={c.name} />
        ))}
      </div>
      <div className="btn-row tight">
          {inn && <Select label="Inn" value={inn.id} onChange={setInnId} options={inns.map((b) => ({ value: b.id, label: b.name }))} />}
        <Select value={room} onChange={setRoom} options={tiers.map((t) => ({ value: t, label: `${LIFESTYLE_LABEL[t]} room (${fmtGp(roomPrices[t])} a night)` }))} />
        <Num value={nights} onChange={(v) => setNights(Math.max(1, Math.round(v)))} min={1} suffix="nights" width={3} />
        <button className="small" disabled={!ids.length || !canRent} onClick={() => dispatch((st, cx) => E.rentRooms(st, cx, ids, room, nights, inn?.id))}>
          Rent ({fmtGp(roomPrices[room] * nights * ids.length)})
        </button>
      </div>
      <div className="btn-row tight">
        <Select value={meal} onChange={setMeal} options={tiers.map((t) => ({ value: t, label: `${LIFESTYLE_LABEL[t]} meal (${fmtGp(MEAL_GP[t])})` }))} />
        <button className="small" disabled={!ids.length || !canEat} onClick={() => dispatch((st, cx) => E.buyMeals(st, cx, ids, meal, 1))}>
          One meal each
        </button>
        <button className="small" disabled={!ids.length || !canEat} onClick={() => dispatch((st, cx) => E.buyMeals(st, cx, ids, meal, MEALS_PER_DAY))}>
          A day&apos;s meals ({fmtGp(MEAL_GP[meal] * MEALS_PER_DAY * ids.length)})
        </button>
      </div>
      {!canRent && <p className="small muted">There is no inn here.</p>}
      <p className="small muted">
        Tonight:{' '}
        {pcs.map((c) => (E.hasRoom(s, c) ? `${c.name} in a ${LIFESTYLE_LABEL[c.lodging!.tier].toLowerCase()} room${c.lodging!.innName ? ` at ${c.lodging!.innName}` : ''}` : `${c.name} has no room`)).join(' · ')}.
        {s.settings.lifestyleRisks ? ' The room sets the risks of town life; no room means sleeping rough.' : ''} Three meals make a day&apos;s food and drink.
      </p>
    </div>
  );
}

function ExchangeRow() {
  const s = useGame();
  const pcs = s.characters.filter((c) => c.kind !== 'mount');
  const [who, setWho] = useState(pcs[0]?.id ?? '');
  const [from, setFrom] = useState<Denom>('cp');
  const [to, setTo] = useState<Denom>('gp');
  const [count, setCount] = useState(100);
  return (
    <div className="btn-row">
      <span className="small">Moneychanger:</span>
      <Select value={who} onChange={setWho} options={pcs.map((c) => ({ value: c.id, label: c.name }))} />
      <Num value={count} onChange={(v) => setCount(Math.max(1, Math.round(v)))} min={1} width={5} />
      <Select value={from} onChange={setFrom} options={DENOMS.map((d) => ({ value: d, label: d }))} />
      <span className="small">into</span>
      <Select value={to} onChange={setTo} options={DENOMS.map((d) => ({ value: d, label: d }))} />
      <button className="small" disabled={!E.localServiceAvailable(s, ['moneylender', 'bank', 'jeweler'])} onClick={() => dispatch((st, cx) => E.exchangeCoins(st, cx, who, from, to, count))}>
        Exchange
      </button>
      <Num label="Fee %" value={s.settings.moneychangerFee} onChange={(v) => edit((d) => void (d.settings.moneychangerFee = Math.max(0, v)))} min={0} step={0.5} width={3} />
    </div>
  );
}

/** Optional rule (Tasha's): hire a co-adventurer who comes with their sidekick class and levels with the party. */
function SidekickCard() {
  const s = useGame();
  const pcs = s.characters.filter((c) => c.kind === 'pc' && !E.isJoinedNpc(c));
  const sidekicks = s.characters.filter((c) => c.sidekick);
  const [kind, setKind] = useState<SidekickKind>('sellsword');
  const [name, setName] = useState('');
  const [wage, setWage] = useState(SIDEKICK_WAGE_GP);
  const [payer, setPayer] = useState('party');
  if (!s.settings.sidekicks) return null;
  const k = SIDEKICK_KINDS[kind];
  const level = sidekickLevelFor(pcs.map((c) => c.level));
  const firsts = SIDEKICK_FEATURES[k.cls].filter((f) => f.level <= level && f.name !== 'Ability Score Improvement').map((f) => f.name);
  const who = name.trim() || `the ${k.label.toLowerCase()}`;
  return (
    <Card title="Sidekicks (Tasha's)">
      {sidekicks.length > 0 && (
        <ul className="plain">
          {sidekicks.map((c) => (
            <li key={c.id} className="armor-row">
              <span>
                <b>{c.name}</b> <span className="small muted">{c.subclass || SIDEKICK_CLASS_LABEL[c.sidekick!.cls]}, level {c.level}, {c.hp}/{c.maxHp} HP{c.sidekick!.wageGp ? `, ${fmtGp(c.sidekick!.wageGp)} a day` : ', a friend'} · purse {fmtGp(c.gp)}</span>
              </span>
              <button className="small ghost" onClick={() => dispatch((st, cx) => E.dismissSidekick(st, cx, c.id))}>
                Part ways
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="form-row">
        <Select label="Hire a" value={kind} onChange={setKind} options={SIDEKICK_KIND_IDS.map((id) => ({ value: id, label: `${SIDEKICK_KINDS[id].label}: ${SIDEKICK_KINDS[id].blurb}` }))} />
        <Text label="Name" value={name} onChange={setName} placeholder={k.label} />
        <Num label="Pay a day" value={wage} onChange={(v) => setWage(Math.max(0, v))} min={0} suffix="GP" width={3} />
        <Select label="Paid by" value={payer} onChange={setPayer} options={[{ value: 'party', label: 'Party (split)' }, ...pcs.map((c) => ({ value: c.id, label: c.name }))]} />
      </div>
      <p className="small">
        A {k.label.toLowerCase()} is a <b>{SIDEKICK_CLASS_LABEL[k.cls]}</b> sidekick{k.role ? ` (${ROLE_LABEL[k.role]})` : ''}, built on the {k.creature} stat block (CR {k.cr}, {k.hp} HP). They join at level <b>{level}</b>, the party&apos;s average{firsts.length ? `, with ${firsts.join(', ')}` : ''}.
      </p>
      <button
        className="primary"
        onClick={() =>
          dispatch((st, cx) =>
            E.hireSidekick(st, cx, { name: name.trim() || k.label, creature: k.creature, cr: k.cr, size: 'Medium', type: 'humanoid', baseHp: k.hp, conScore: k.con, passivePerception: k.passivePerception, darkvision: 0, speaks: true, cls: k.cls, role: k.role, wageGp: wage, payerId: payer }),
          )
        }
      >
        Hire {who} ({fmtGp(wage)} a day)
      </button>
      <Rule>
        Ongoing combat allies join as sidekicks, including paid co-adventurers. Warriors, Experts and Spellcasters start at the party&apos;s average level and gain a level whenever that average rises. Count each sidekick as a character for encounter difficulty. Paid sidekicks receive their daily wage in their own purse. Use Camp to train a tamed creature to fight or win over someone met along the way.
      </Rule>
    </Card>
  );
}

function HirelingsCard() {
  const { measure } = useUnits();
  const messengerRate = `2 CP per ${measure(1, 'miles')}`;
  const s = useGame();
  const pcs = s.characters.filter((c) => c.kind !== 'mount');
  const [role, setRole] = useState<HirelingRole>('guard');
  const [name, setName] = useState('');
  const [payer, setPayer] = useState('party');
  const [miles, setMiles] = useState(10);
  const [volunteer, setVolunteer] = useState(false);
  const [combat, setCombat] = useState(false);
  const fightsWithParty = role === 'guard' && combat && s.settings.sidekicks;
  const info = HIRELING_ROLES[role];
  const hireProblem = volunteer ? undefined : E.hirelingProblem(s, role);
  const employer = E.townProviders(s, E.hirelingProviders(role))[0];
  const set = (id: string, patch: Partial<Hireling>) => edit((d) => void Object.assign(d.hirelings.find((x) => x.id === id)!, patch));
  return (
    <Card title="Hirelings" className="span-2">
      {s.hirelings.length === 0 && <p className="muted small">Nobody on the payroll.</p>}
      <ul className="plain">
        {s.hirelings.map((h) => {
          const r = HIRELING_ROLES[h.role] ?? HIRELING_ROLES.other;
          return (
            <li key={h.id} className="facility">
              <div className="armor-row">
                <span>
                  <b>{h.name}</b> <Pill tone="muted">{r.label}</Pill>{' '}
                  <span className="muted small">
                    {h.volunteer ? 'Volunteer · unpaid' : <>{fmtGp(h.wageGp)}/day, paid by {h.payer === 'party' ? 'the party' : E.charById(s, h.payer)?.name ?? '?'}{h.hiredAt ? ` · hired at ${h.hiredAt}` : ''}</>}
                  </span>
                </span>
                <span className="btn-row tight">
                  {h.loyalty?.score === 0 ? <Pill tone="muted">Left the party</Pill>
                    : <Toggle checked={h.active} onChange={(v) => set(h.id, { active: v })} label={h.volunteer ? 'With party' : 'Employed'} />}
                  <button className="ghost small bad" aria-label={`Dismiss ${h.name}`} onClick={() => edit((d) => void (d.hirelings = d.hirelings.filter((x) => x.id !== h.id)))}>
                    ✕
                  </button>
                </span>
              </div>
              <NpcProfile profile={h} />
              <p className="small muted">
                {r.does}
                {r.hook ? ` ${r.hook}` : ''}
              </p>
              <div className="btn-row tight">
                {r.skill && <Num label={`${r.skill} bonus`} value={h.bonus} onChange={(v) => set(h.id, { bonus: Math.round(v) })} width={2} />}
                <Num label="Passive Perception" value={h.passivePerception} onChange={(v) => set(h.id, { passivePerception: Math.round(v) })} width={2} />
                {h.role === 'torchbearer' && h.active && (
                  <button className="small" onClick={() => dispatch((st, cx) => E.torchbearerLights(st, cx, h.id))}>
                    Light a torch (1 h)
                  </button>
                )}
                {h.role === 'messenger' && h.active && (
                  <>
                    <MeasureInput unit="miles" value={miles} onChange={(v) => setMiles(Math.max(1, v))} min={1} width={4} />
                    <button className="small" onClick={() => dispatch((st, cx) => E.sendMessage(st, cx, h.id, miles, h.payer))}>
                      Send a message ({h.volunteer ? 'unpaid' : fmtGp(miles * MESSENGER_GP_PER_MILE)})
                    </button>
                  </>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      <h3>Hire someone</h3>
      <div className="form-row">
        <Select label="Job" value={role} onChange={setRole} options={(Object.keys(HIRELING_ROLES) as HirelingRole[]).map((k) => ({ value: k, label: `${HIRELING_ROLES[k].label} (${HIRELING_ROLES[k].skilled ? 'skilled' : 'untrained'})` }))} />
        <Text label="Name" value={name} onChange={setName} placeholder={info.label} />
        <Toggle checked={volunteer} onChange={setVolunteer} label="Joins as an unpaid volunteer" />
        <Select label="Paid by" value={payer} onChange={setPayer} options={[{ value: 'party', label: 'Party (split)' }, ...pcs.map((c) => ({ value: c.id, label: c.name }))]} />
      </div>
      <p className="small">
        {fightsWithParty ? 'Joins as a Warrior sidekick and levels with the party.' : <>{info.does} {info.hook && <span className="good-text">{info.hook}</span>}</>}
      </p>
      {role === 'guard' && s.settings.sidekicks && <Toggle checked={combat} onChange={setCombat} label="Joins the party as an ongoing combat ally" />}
      {(hireProblem || employer) && <p className="small muted">{hireProblem ?? `Ask at ${employer!.name}.`}</p>}
      <button
        disabled={!!hireProblem}
        onClick={() => {
          dispatch((state, ctx) => E.employHireling(state, ctx, role, name, payer, volunteer, fightsWithParty));
          setName('');
        }}
      >
        {volunteer ? 'Add' : 'Hire'} {name.trim() || info.label} ({volunteer ? 'unpaid' : role === 'messenger' ? messengerRate : `${fmtGp(info.skilled ? HIRELING_WAGE.skilled : HIRELING_WAGE.untrained)}/day`})
      </button>
      <Rule>Skilled hirelings cost 2 GP a day and untrained ones 2 SP, charged at midnight. Messengers charge {messengerRate} instead.</Rule>
      <WaysAround topic={'hirelings'} />
    </Card>
  );
}

function LoyaltyCard() {
  const s = useGame();
  const max = E.loyaltyMaximum(s);
  const pcs = s.characters.filter((c) => c.kind === 'pc' && !E.isJoinedNpc(c) && E.alive(c));
  const [character, setCharacter] = useState('');
  const [wage, setWage] = useState(0);
  const [payer, setPayer] = useState('party');
  const [combat, setCombat] = useState(false);
  const [cr, setCr] = useState('');
  const tracksCombat = combat && s.settings.sidekicks;
  const eligible = s.characters.filter((c) => c.kind === 'pc' && !c.sidekick && E.alive(c));
  const selected = eligible.find((c) => c.id === character);
  const combatProblem = tracksCombat ? E.sidekickBlocked(cr, 'warrior', true) : null;
  const candidates = pcs.filter((c) => c.id !== character);
  const members = [
    ...s.hirelings.filter((h) => h.active).map((h) => ({ ...h, kind: 'hireling' as const })),
    ...s.characters.filter((c) => E.isJoinedNpc(c) && E.alive(c)).map((c) => ({ ...c, kind: 'character' as const })),
  ];
  return <Card title="NPC Loyalty" className="span-2">
    <details>
      <summary>GM only · Review Loyalty</summary>
      <p className="small">New NPCs start at half the highest Charisma score among player characters. At Loyalty 0 they leave the party.</p>
      {members.map((member) => {
        const target = { kind: member.kind, id: member.id };
        const score = Math.min(max, member.loyalty?.score ?? Math.floor(max / 2));
        return <div key={member.kind + member.id} className="facility">
          <div className="form-row">
            <strong>{member.name}</strong>
            <Num label="Loyalty" value={score} min={0} max={max} width={2}
              onChange={(value) => dispatch((d, c) => E.changeNpcLoyalty(d, c, target, Math.round(value)), 'Change NPC loyalty')} />
            <span className="small muted">of {max} · {score >= 10 ? 'Loyal' : 'Tenuous'}</span>
          </div>
          <div className="btn-row">
            <button onClick={() => dispatch((d, c) => E.changeNpcLoyalty(d, c, target, 'help'), 'Help an NPC')}>Help or rescue (+1d4)</button>
            <button onClick={() => dispatch((d, c) => E.changeNpcLoyalty(d, c, target, 'mistreat'), 'Disregard an NPC')}>Act against their values (−1d4)</button>
            <button onClick={() => dispatch((d, c) => E.changeNpcLoyalty(d, c, target, 'abuse'), 'Abuse or endanger an NPC')}>Abuse or endanger (−2d4)</button>
          </div>
        </div>;
      })}
      <p className="small">A paid NPC who quits returns half the last payment recorded in the ledger, rounded down to copper. An NPC with a tracked purse can return up to what they have.</p>
      {eligible.length > 0 && <div className="form-row">
        <Select label="Character sheet for an NPC" value={character} onChange={(v) => { setCharacter(v); setPayer('party'); }}
          options={[{ value: '', label: 'Choose a character' }, ...eligible.map((c) => ({ value: c.id, label: c.name }))]} />
        {selected && s.settings.sidekicks && <Toggle checked={tracksCombat} onChange={setCombat} label="Joins the party as an ongoing combat ally" />}
        {selected && tracksCombat && <Text label="Stat block CR" value={cr} onChange={setCr} placeholder="1/2 or lower" />}
        {!selected?.npcCompanion && <Num label="Daily pay (0 for unpaid)" value={wage} min={0} suffix="GP" onChange={setWage} />}
        {!selected?.npcCompanion && wage > 0 && <Select label="Paid by" value={payer} onChange={setPayer} options={[
          { value: 'party', label: 'Party (split)' }, ...candidates.map((c) => ({ value: c.id, label: c.name })),
        ]} />}
        <button disabled={!selected || (!!selected.npcCompanion && !tracksCombat) || !!combatProblem} onClick={() => {
          dispatch((d, c) => E.markNpcCompanion(d, c, character, wage, payer, tracksCombat ? cr : undefined));
          setCharacter(''); setWage(0); setPayer('party'); setCombat(false); setCr('');
        }}>{tracksCombat ? 'Join as a Warrior sidekick' : 'Mark as joined NPC'}</button>
      </div>}
    </details>
  </Card>;
}

function MountsCard() {
  const { measure } = useUnits();
  const s = useGame();
  const mounts = s.characters.filter((c) => c.kind === 'mount');
  const pcs = s.characters.filter((c) => c.kind !== 'mount');
  const [preset, setPreset] = useState(MOUNT_PRESETS[0].name);
  const [name, setName] = useState('');
  const [buyer, setBuyer] = useState<string>('free');
  const [stableId, setStableId] = useState('');
  const stables = E.townProviders(s, ['stable', 'inn']);
  const stable = stables.find((entry) => entry.id === stableId) ?? stables[0];
  const traveling = mounts.filter((mount) => E.alive(mount) && E.mountWithParty(mount));
  const [days, setDays] = useState(5);
  const p = MOUNT_PRESETS.find((x) => x.name === preset)!;
  return (
    <Card title="Mounts and animals">
      {mounts.length === 0 && <p className="muted small">No mounts yet.</p>}
      {stable && <Select label="Board at" value={stable.id} onChange={setStableId} options={stables.map((entry) => ({ value: entry.id, label: entry.name }))} />}
      <ul className="plain">
        {mounts.map((m) => (
          <li key={m.id} className="armor-row">
            <span>
              <b>{m.name}</b>{' '}
              <span className="muted small">
                {m.size}, Speed {measure(m.speed, 'ft')} · needs {measure(foodNeedLb(m), 'lb')} food and {measure(WATER_GAL_PER_DAY[m.size], 'gal')} water a day · carrying {measure(m.rationsLb, 'lb')} feed (
                {(m.rationsLb / foodNeedLb(m)).toFixed(1)} days)
              </span>{' '}
              {m.exhaustion > 0 && <Pill tone="warn">Exhaustion {m.exhaustion}</Pill>}
              {needsExoticSaddle(m) && <Pill tone="bad">needs an Exotic Saddle</Pill>}{' '}
              {m.saddle === 'none' && !needsExoticSaddle(m) && <Pill tone="warn" title="Table rule: Disadvantage on checks to stay mounted, and no galloping">bareback</Pill>}{' '}
              <Select
                value={m.saddle ?? 'riding'}
                onChange={(v: Saddle) => edit((d) => void (d.characters.find((x) => x.id === m.id)!.saddle = v))}
                options={(Object.keys(SADDLE_LABEL) as Saddle[]).map((k) => ({ value: k, label: SADDLE_LABEL[k].split(' (')[0] }))}
              />
            </span>
            {E.alive(m) && (m.mountBoarding ? (
              <span className="small">
                {m.mountBoarding.provider}, {m.mountBoarding.place} · {m.mountBoarding.sold ? 'Sold for unpaid board' : `${fmtGp(m.mountBoarding.owedGp)} due`}{' '}
                {!m.mountBoarding.sold && <button className="small" disabled={!E.canCollectMount(s, m)} onClick={() => dispatch((st, cx) => E.collectMount(st, cx, m.id))}>Collect mount</button>}
              </span>
            ) : stable && <button className="small" onClick={() => dispatch((st, cx) => E.boardMount(st, cx, m.id, stable.id))}>Board mount</button>)}
            <button className="ghost small bad" aria-label={`Remove ${m.name}`} onClick={() => confirm(`Remove ${m.name}?`) && edit((d) => void (d.characters = d.characters.filter((x) => x.id !== m.id)))}>
              ✕
            </button>
          </li>
        ))}
      </ul>
      {traveling.length > 0 && (
        <div className="btn-row">
          <Num value={days} onChange={(v) => setDays(Math.max(1, Math.round(v)))} min={1} suffix="days" width={3} />
          <button onClick={() => dispatch((st, cx) => E.buyFeed(st, cx, days))}>
            Buy feed ({fmtGp(FEED_GP_PER_DAY * days * traveling.length)})
          </button>
        </div>
      )}
      <h3>Add a mount</h3>
      <div className="form-row">
        <Select label="Animal" value={preset} onChange={setPreset} options={MOUNT_PRESETS.map((x) => ({ value: x.name, label: `${x.name} (${x.size}, ${fmtGp(x.gp)})` }))} />
        <Text label="Name" value={name} onChange={setName} placeholder={p.name} />
        <Select
          label="Paid by"
          value={buyer}
          onChange={setBuyer}
          options={[{ value: 'free', label: 'Already owned' }, { value: '', label: 'Party (split)' }, ...pcs.map((c) => ({ value: c.id, label: c.name }))]}
        />
      </div>
      <button className="primary" onClick={() => (dispatch((st, cx) => E.addMount(st, cx, p, name.trim(), buyer === 'free' ? null : buyer)), setName(''))}>
        Add {name.trim() || p.name}
      </button>
      <Rule>
        Mounts follow the same food, water, temperature and Exhaustion rules as everyone else. Party meals feed them from their feed.{' '}
        {s.settings.stabling
          ? `Boarding includes food, water, and a night's rest. Each night adds ${fmtGp(STABLING_GP_PER_DAY + FEED_GP_PER_DAY)} to the bill. In settlements without a directory, daily stabling is automatic.`
          : "Town lifestyle doesn't cover them, so water them every day (for example with \"Top up today's water\")."}{' '}
        Saddles (2024 PHB): a Military Saddle gives Advantage on checks to stay mounted; flying and swimming mounts need an Exotic Saddle. Table rule: riding bareback means Disadvantage on checks to stay mounted, and no galloping. Set how a mount moves on the Characters tab.
      </Rule>
      <WaysAround topic={'mounts'} />
    </Card>
  );
}

function ServicesCard() {
  const s = useGame();
  const pcs = s.characters.filter((c) => c.kind !== 'mount' && E.alive(c));
  const [payer, setPayer] = useState('party');
  const [fare, setFare] = useState(PASSAGE[0].id);
  const [amount, setAmount] = useState(20);
  const [people, setPeople] = useState(pcs.length || 1);
  const town = E.currentTown(s);
  const [pickedHere, setHere] = useState<Settlement>('town');
  const here = town?.size ?? pickedHere;
  const [spell, setSpell] = useState(COMMON_SPELL_REQUESTS[0].name);
  const [custom, setCustom] = useState(1);
  const [tradition, setTradition] = useState<'arcane' | 'divine'>('arcane');
  const [target, setTarget] = useState('');
  const payers = payer === 'party' ? pcs.map((c) => c.id) : [payer];
  const f = PASSAGE.find((x) => x.id === fare)!;
  const fareGp = ((f.gpPerMile ?? 0) * amount + (f.gpPerDay ?? 0) * amount + (f.gpFlat ?? 0)) * people;
  const req = COMMON_SPELL_REQUESTS.find((x) => x.name === spell);
  const level = req ? req.level : custom;
  const tier = [...SPELL_SERVICES].reverse().find((t) => level >= t.minLevel)!;
  const sizeAllows = spellServiceAvailable(tier.where, here);
  const types = E.spellProviders(level, req ? (req.tradition ?? 'divine') : tradition);
  const casters = E.townProviders(s, types);
  const available = sizeAllows && E.localServiceAvailable(s, types);
  const fareTypes = E.fareProviders(fare);
  const fareProviders = E.townProviders(s, fareTypes);
  const freeByPatron = !!s.patron && level <= (PATRONS[s.patron.kind].freeSpellLevel ?? -1);
  const spellGp = freeByPatron ? 0 : tier.gp + (req?.componentGp ?? 0);
  return (
    <Card title="Services: passage and spellcasting">
      <Select label="Who pays" value={payer} onChange={setPayer} options={[{ value: 'party', label: 'Split across the party' }, ...pcs.map((c) => ({ value: c.id, label: c.name }))]} />
      <h3>Passage and tolls</h3>
      <div className="form-row">
        <Select label="Fare" value={fare} onChange={setFare} options={PASSAGE.map((x) => ({ value: x.id, label: x.label }))} />
        {!f.gpFlat && <Num label={f.gpPerDay ? 'Days' : 'Miles'} value={amount} onChange={(v) => setAmount(Math.max(0, Math.round(v)))} min={0} width={5} />}
        <Num label="Passengers" value={people} onChange={(v) => setPeople(Math.max(1, Math.round(v)))} min={1} width={3} />
      </div>
      <button className="small" disabled={!E.localServiceAvailable(s, fareTypes)} onClick={() => dispatch((st, cx) => E.bookPassage(st, cx, fare, payers, amount, people))}>
        Pay {fmtGp(fareGp)}
      </button>
      {town && <span className="small muted"> {fareProviders[0]?.name ?? 'No provider open here.'}</span>}
      <h3>Spellcasting</h3>
      <div className="form-row">
        {town ? <span className="small">In the {here} of {town.name}</span> : <Select label="Settlement" value={here} onChange={setHere} options={[{ value: 'village', label: 'Village' }, { value: 'town', label: 'Town' }, { value: 'city', label: 'City' }]} />}
        <Select label="Spell" value={spell} onChange={setSpell} options={[...COMMON_SPELL_REQUESTS.map((x) => ({ value: x.name, label: `${x.name} (level ${x.level})` })), { value: '', label: 'Another spell…' }]} />
        {!req && <Select label="Magic" value={tradition} onChange={setTradition} options={[{ value: 'arcane', label: 'Arcane' }, { value: 'divine', label: 'Divine' }]} />}
        {!req && <Num label="Spell level" value={custom} onChange={(v) => setCustom(Math.max(0, Math.min(9, Math.round(v))))} min={0} max={9} width={2} />}
      </div>
      <p className="small">
        {tier.level}: {fmtGp(tier.gp)}
        {req?.componentGp ? ` + ${fmtGp(req.componentGp)} components` : ''}. {!sizeAllows ? `Only found in a ${tier.where === 'city' ? 'city' : 'town or city'}.` : casters.length ? `Available at ${casters[0].name}.` : town ? 'No caster is available here.' : 'A caster can be found here.'}
        {req && <span className="muted"> {req.note}</span>}
        {freeByPatron && <span className="good-text"> Free through {s.patron!.name} (components included), if the cause serves the faith.</span>}
      </p>
      {req && TARGET_SPELLS[req.name] && (
        <Select label="Cast on" value={target} onChange={setTarget} options={[{ value: '', label: 'Choose…' }, ...s.characters.map((c) => ({ value: c.id, label: `${c.name}${c.diedAt != null ? ' (dead)' : ''}` }))]} />
      )}
      <button
        className="small"
        disabled={!available || (!!req && !!TARGET_SPELLS[req.name] && !target)}
        onClick={() => dispatch((st, cx) => E.buySpellcasting(st, cx, { spell, level, tradition, here, payerIds: payers, targetId: target }))}
      >
        Pay {fmtGp(spellGp)}
        {req && TARGET_SPELLS[req.name] ? ' and cast' : ''}
      </button>
      <Rule>2024 PHB services. Higher-level casters are harder to find: level 3+ only in towns and cities, level 6+ only in cities. Spells with costly components add their cost. During downtime, daily food and lodging are part of lifestyle expenses; day to day, rent rooms and buy meals under Gold and lifestyle.</Rule>
      <WaysAround topic={'services'} />
    </Card>
  );
}

function ShopCard() {
  const s = useGame();
  const pcs = s.characters.filter((c) => c.kind !== 'mount' && E.alive(c));
  const [who, setWho] = useState('');
  const town = E.localShop(s);
  const [pickedHere, setHere] = useState<Settlement>('town');
  const here = town?.size ?? pickedHere;
  const [special, setSpecial] = useState('');
  const [group, setGroup] = useState('Gear');
  const [item, setItem] = useState('');
  const [qty, setQty] = useState(1);
  const [faction, setFaction] = useState('');
  const [sellId, setSellId] = useState('');
  const [sellQty, setSellQty] = useState(1);
  const [loot, setLoot] = useState(100);
  const [lootWhat, setLootWhat] = useState('');
  const [lootIds, setLootIds] = useState<string[]>([]);
  const whoId = pcs.find((c) => c.id === who)?.id ?? pcs[0]?.id ?? '';
  const buyer = pcs.find((c) => c.id === whoId);
  const groups = [...new Set(ITEM_PRICES.map((p) => p.group))];
  const list = ITEM_PRICES.filter((p) => p.group === group);
  const pick = list.find((p) => p.name === item) ?? list[0];
  const friends = s.factions.filter((f) => f.renown >= 3);
  const patron = s.patron ? PATRONS[s.patron.kind] : null;
  const discount = Math.max(
    friends.some((f) => f.id === faction) && pick && pick.group !== 'Vehicles' && pick.group !== 'Mounts' ? RENOWN_DISCOUNT : 0,
    patron?.discountAll ?? 0,
    pick && (pick.group === 'Weapons' || pick.group === 'Armor') ? (patron?.discountArms ?? 0) : 0,
  );
  const sold = pick && town ? townSells(town, pick) : null;
  const stocked = pick ? (sold ? sold.ok : inStock(pick.gp, here)) : false;
  const specials = town ? townSpecials(town) : [];
  const spec = specials.find((x) => x.item.name === special) ?? specials[0];
  const sellable = buyer?.inventory ?? [];
  const sell = sellable.find((i) => i.id === sellId) ?? sellable[0];
  const buyers = sell ? E.localBuyers(s, sell) : undefined;
  const sellUnit = sell ? (sell.valueGp ?? priceOf(sell.name)) : undefined;
  const payees = lootIds.length ? lootIds : pcs.map((c) => c.id);
  return (
    <Card title="Shop and loot">
      <div className="form-row">
        <Select label="Who" value={whoId} onChange={setWho} options={pcs.map((c) => ({ value: c.id, label: `${c.name} (${fmtGp(c.gp)})` }))} />
        {town ? <span className="small">Shops of {town.name} ({here})</span> : <Select label="Settlement" value={here} onChange={setHere} options={[{ value: 'village', label: 'Village' }, { value: 'town', label: 'Town' }, { value: 'city', label: 'City' }]} />}
        {friends.length > 0 && <Select label="Faction contact" value={faction} onChange={setFaction} options={[{ value: '', label: 'None' }, ...friends.map((f) => ({ value: f.id, label: `${f.name} (renown ${f.renown})` }))]} />}
      </div>
      <h3>Buy</h3>
      <div className="form-row">
        <Select label="Category" value={group} onChange={(v) => (setGroup(v), setItem(''))} options={groups} />
        <Select label="Item" value={pick?.name ?? ''} onChange={setItem} options={list.map((p) => ({ value: p.name, label: `${p.name} (${fmtGp(p.gp)})` }))} />
        <Num label="Qty" value={qty} onChange={(v) => setQty(Math.max(1, Math.round(v)))} min={1} width={3} />
      </div>
      <button className="small" disabled={!pick || !stocked || !buyer} onClick={() => dispatch((st, cx) => E.buyItem(st, cx, whoId, pick!.name, qty, pick!.gp, discount))}>
        Buy for {fmtGp(Math.round((pick?.gp ?? 0) * qty * (1 - discount) * 100) / 100)}
      </button>
      {sold ? (
        sold.ok ? (
          <span className="small muted"> At {sold.at.map((b) => b.name).join(', ')}.</span>
        ) : (
          <span className="small warn-text"> {sold.why}</span>
        )
      ) : (
        !stocked && <span className="small warn-text"> Not sold in a {here} (2024 DMG: up to {STOCK_LIMIT[here].toLocaleString()} GP).</span>
      )}
      {spec && (
        <>
          <h3>Specialty goods</h3>
          <div className="form-row">
            <Select label="Item" value={spec.item.name} onChange={setSpecial} options={specials.map((x) => ({ value: x.item.name, label: `${x.item.name} (${fmtGp(x.item.gp)})${x.item.note ? ` · ${x.item.note}` : ''}${x.ok ? '' : ' · too costly here'}` }))} />
            <Num label="Qty" value={qty} onChange={(v) => setQty(Math.max(1, Math.round(v)))} min={1} width={3} />
          </div>
          <button className="small" disabled={!spec.ok || !buyer} onClick={() => dispatch((st, cx) => E.buyItem(st, cx, whoId, spec.item.name, qty, spec.item.gp, 0))}>
            Buy for {fmtGp(spec.item.gp * qty)}
          </button>
          <span className="small muted"> At {spec.building.name}.{spec.ok ? '' : ` Too costly for a ${here} (up to ${SETTLEMENT_SIZE[here].maxGp.toLocaleString()} GP).`}</span>
        </>
      )}
      <h3>Sell</h3>
      {sellable.length === 0 ? (
        <p className="small muted">Nothing in {buyer?.name ?? 'their'} inventory.</p>
      ) : (
        <>
          <div className="form-row">
            <Select label="Item" value={sell?.id ?? ''} onChange={setSellId} options={sellable.map((i) => ({ value: i.id, label: `${i.name} ×${i.qty}${valueUnknown(i) ? ' (value unknown)' : ''}` }))} />
            <Num label="Qty" value={sellQty} onChange={(v) => setSellQty(Math.max(1, Math.round(v)))} min={1} width={3} />
          </div>
          <button className="small" disabled={sellUnit == null || buyers?.length === 0} onClick={() => dispatch((st, cx) => E.sellItem(st, cx, whoId, sell!.id, sellQty))}>
            {sellUnit == null ? 'Value unknown' : valueUnknown(sell!) ? 'Sell (value unknown: the buyer names a price)' : `Sell for ${fmtGp(Math.round(sellUnit * Math.min(sellQty, sell!.qty) * saleRate(sell!.name, sell!.treasure?.kind) * 100) / 100)}`}
          </button>
          {buyers && <span className="small muted"> {buyers.length ? `Buyer: ${buyers[0].name}.` : 'No open shop here buys this item.'}</span>}
        </>
      )}
      {Math.max(0, ...s.factions.map((f) => f.renown)) >= 10 && <FactionSupply buyerId={whoId} />}
      <h3>Split loot</h3>
      <div className="form-row">
        <Num label="Coin" value={loot} onChange={(v) => setLoot(Math.max(0, v))} min={0} suffix="GP" width={6} />
        <Text label="From" value={lootWhat} onChange={setLootWhat} placeholder="e.g. the ogre's hoard" />
      </div>
      <div className="btn-row tight">
        {pcs.map((c) => (
          <Toggle key={c.id} checked={payees.includes(c.id)} onChange={(v) => setLootIds(v ? [...payees.filter((x) => x !== c.id), c.id] : payees.filter((x) => x !== c.id))} label={c.name} />
        ))}
      </div>
      <button className="small" disabled={!loot || !payees.length} onClick={() => dispatch((st, cx) => E.splitLoot(st, cx, loot, payees, lootWhat))}>
        Split {fmtGp(loot)} {payees.length} ways
      </button>
      <Rule>
        2024 PHB prices. Selling: equipment in good condition fetches half its price; gems, jewelry, art objects and trade goods keep their full value. Magic items are sold as downtime deals (Downtime tab). 2024 DMG: what a settlement has for sale depends on its size (and, once rolled up, its shops). Table rule: a {Math.round(RENOWN_DISCOUNT * 100)}% discount through a faction where you have Renown 3+.
      </Rule>
      <WaysAround topic={'shopping'} />
    </Card>
  );
}

function FactionSupply({ buyerId }: { buyerId: string }) {
  const [name, setName] = useState('Potion of Greater Healing');
  const [rarity, setRarity] = useState<'common' | 'uncommon'>('uncommon');
  return (
    <>
      <h3>Faction supply (Renown 10+)</h3>
      <div className="form-row">
        <Text label="Potion or scroll" value={name} onChange={setName} />
        <Select label="Rarity" value={rarity} onChange={setRarity} options={[{ value: 'common', label: 'Common (50 GP)' }, { value: 'uncommon', label: 'Uncommon (200 GP)' }]} />
      </div>
      <button className="small" disabled={!name.trim() || !buyerId} onClick={() => dispatch((st, cx) => E.factionSupply(st, cx, buyerId, name.trim(), rarity))}>
        Get it through contacts
      </button>
      <p className="small muted">DMG: Renown 10+ can open access to potions and scrolls. Priced at half the 2024 DMG value for consumables (table rule).</p>
    </>
  );
}

function DebtsCard() {
  const s = useGame();
  const pcs = s.characters.filter((c) => c.kind !== 'mount');
  const [who, setWho] = useState('');
  const [kind, setKind] = useState<CreditorKind>('lawful');
  const [creditor, setCreditor] = useState('');
  const [amount, setAmount] = useState(100);
  const [rate, setRate] = useState(WEEKLY_INTEREST.lawful * 100);
  const [due, setDue] = useState(DUE_DAYS.lawful);
  const [pay, setPay] = useState<Record<string, number>>({});
  const whoId = pcs.find((c) => c.id === who)?.id ?? pcs[0]?.id ?? '';
  return (
    <Card title="Debts">
      {s.debts.length === 0 && <p className="muted small">Nobody owes anything.</p>}
      <ul className="plain">
        {s.debts.map((d) => {
          const c = E.charById(s, d.debtorId);
          const overdue = s.dayIndex - d.dueDay;
          const next = ESCALATION[d.kind].find((x) => !d.steps.includes(x.label));
          return (
            <li key={d.id} className="facility">
              <div className="armor-row">
                <span>
                  <b>{c?.name}</b> owes <b>{d.creditor}</b> {fmtGp(d.owed)} <span className="small muted">({CREDITOR_LABEL[d.kind].split(' (')[0]}{d.rate ? `, ${Math.round(d.rate * 100)}%/week` : ''})</span>{' '}
                  {d.imprisoned ? <Pill tone="bad">In debtors&apos; prison</Pill> : overdue >= 0 ? <Pill tone="bad">{Math.floor(overdue / 7) + 1} week(s) overdue</Pill> : <Pill tone="muted">Due in {-overdue} day(s)</Pill>}
                </span>
              </div>
              {d.steps.length > 0 && <p className="small">Already: {d.steps.join(', ')}.</p>}
              {next && !d.imprisoned && <p className="small muted">Next if unpaid: week {next.week} overdue, {next.text}{d.owed < LENIENT_GP && next.action !== 'warn' ? ' (not for a debt this small)' : ''}.</p>}
              <div className="btn-row tight">
                <Num value={pay[d.id] ?? Math.min(d.owed, Math.max(0, c?.gp ?? 0))} onChange={(v) => setPay({ ...pay, [d.id]: Math.max(0, v) })} min={0} suffix="GP" width={6} />
                <button className="small" onClick={() => dispatch((st, cx) => E.payDebt(st, cx, d.id, pay[d.id] ?? d.owed))}>
                  Pay
                </button>
                {d.kind === 'criminal' && d.steps.includes('Forced service') && (
                  <button className="small ghost" onClick={() => dispatch((st, cx) => E.serveCreditor(st, cx, d.id))}>
                    Do their job (−25%)
                  </button>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      <h3>Borrow</h3>
      <div className="form-row">
        <Select label="Who" value={whoId} onChange={setWho} options={pcs.map((c) => ({ value: c.id, label: c.name }))} />
        <Select
          label="Lender"
          value={kind}
          onChange={(v) => {
            setKind(v);
            setRate(WEEKLY_INTEREST[v] * 100);
            setDue(DUE_DAYS[v]);
          }}
          options={(Object.keys(CREDITOR_LABEL) as CreditorKind[]).map((k) => ({ value: k, label: CREDITOR_LABEL[k] }))}
        />
        <Text label="Name" value={creditor} onChange={setCreditor} placeholder="e.g. Kundarak Bank, Mother Yellowtooth" />
        <Num label="Amount" value={amount} onChange={(v) => setAmount(Math.max(1, v))} min={1} suffix="GP" width={6} />
        <Num label="Interest" value={rate} onChange={(v) => setRate(Math.max(0, v))} min={0} suffix="%/week" width={3} />
        <Num label="Due in" value={due} onChange={(v) => setDue(Math.max(1, Math.round(v)))} min={1} suffix="days" width={3} />
      </div>
      <button className="small" disabled={!whoId} onClick={() => dispatch((st, cx) => E.borrow(st, cx, whoId, creditor.trim(), kind, amount, rate / 100, due))}>
        Borrow {fmtGp(amount)}
      </button>
      <Rule>
        Table rule: neither 2024 book covers debt. Interest compounds weekly. Overdue debts escalate by creditor: lawful lenders send a notice, then bailiffs seize coin and goods at half value, then debtors&apos; prison (working off a laborer&apos;s wage); criminals threaten, send enforcers, demand an unpaid job, then turn violent and become a rival; noble houses blacken your name (renown −1) and seize property; temples ask penance, then a quest. Debts under {LENIENT_GP} GP never go past a warning. A purse that goes negative becomes a debt at the day&apos;s end.
      </Rule>
    </Card>
  );
}
