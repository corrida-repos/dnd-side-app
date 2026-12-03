import { describe, expect, it } from 'vitest';
import * as E from './engine';
import { createDefaultState, newCharacter } from './defaults';
import type { Facility, State } from './types';

const ctx = (v = 0.5): E.Ctx => ({ rng: () => v });

function keep(level = 9): State {
  let s = createDefaultState(() => 0);
  s.settings.sleepDeprivation = false;
  s.characters = [newCharacter({ name: 'Lord', gp: 5000, level, needsFood: false, needsWater: false })];
  s.log = [];
  s = E.foundBastion(s, ctx(), s.characters[0].id, 'Keep');
  return s;
}
const fac = (name: string, extra: Partial<Facility> = {}): Facility => ({ id: name, name, kind: 'special', size: 'roomy', order: 'Craft', orderNote: '', building: null, built: true, ...extra });
function turn(s: State, rng = 0.5): State {
  s.bastions[0].lastTurnDay = s.dayIndex - 7;
  return E.resolveBastionTurn(s, ctx(rng), s.bastions[0].id);
}
const stash = (s: State) => s.stashes.find((x) => x.id === `bastion-${s.bastions[0].id}`)?.items ?? [];

describe('Bastion orders', () => {
  it('a Barrack recruits four defenders on the following turn', () => {
    let s = keep();
    s.bastions[0].facilities.push(fac('Barrack', { order: 'Recruit', plan: { option: 'recruit' } }));
    s = turn(s);
    expect(s.bastions[0].facilities.find((f) => f.name === 'Barrack')!.work?.daysLeft).toBe(7);
    s = turn(s);
    expect(E.bastionDefenders(s.bastions[0])).toBe(4);
  });

  it('a Smithy crafts gear by PHB rules with its two hirelings sharing the work', () => {
    let s = keep();
    s.bastions[0].facilities.push(fac('Smithy', { plan: { option: 'gear', text: 'Longsword', gp: 15 } }));
    s = turn(s);
    expect(s.characters[0].gp).toBe(5000 - 7);
    s = turn(s);
    expect(stash(s).some((i) => i.name === 'Longsword')).toBe(true);
  });

  it('a Garden harvests its chosen product, and a Gaming Hall pays out', () => {
    let s = keep();
    s.bastions[0].facilities.push(fac('Garden', { order: 'Harvest', plan: { option: 'harvest' }, gardens: [{ type: 'Herb', product: 'potion' }] }));
    s.bastions[0].facilities.push(fac('Gaming Hall', { size: 'vast', order: 'Trade', plan: { option: 'gamble' } }));
    s = turn(s);
    const gp = s.characters[0].gp;
    s = turn(s, 0.1);
    expect(stash(s).find((i) => i.name === 'Potion of Healing')?.qty).toBe(1);
    expect(s.characters[0].gp).toBeGreaterThan(gp);
  });

  it('magic item crafting needs level 9', () => {
    let s = keep(5);
    s.bastions[0].facilities.push(fac('Arcane Study', { plan: { option: 'magic', text: 'Wand of Magic Detection', rarity: 'Uncommon' } }));
    s = turn(s);
    expect(s.bastions[0].facilities.find((f) => f.name === 'Arcane Study')!.work).toBeFalsy();
  });
});

describe('Bastion events', () => {
  it('an attack kills a defender for each 1 on 6d6', () => {
    let s = keep();
    s.bastions[0].defenders = 5;
    s.bastions[0].maintain = true;
    // d100 roll from rng 0.52 → 53 (Attack); then six d6 at the same rng → 4s, no losses
    s = turn(s, 0.52);
    expect(s.bastions[0].lastEvent).toMatch(/Attack/);
    expect(E.bastionDefenders(s.bastions[0])).toBe(5);
  });

  it('a criminal hireling asks for a bribe, and paying it costs gold', () => {
    let s = keep();
    s.bastions[0].maintain = true;
    s = turn(s, 0.565);
    expect(s.bastions[0].decision?.kind).toBe('bribe');
    const gp = s.characters[0].gp;
    s = E.resolveBastionDecision(s, ctx(), s.bastions[0].id, true);
    expect(s.characters[0].gp).toBeLessThan(gp);
    expect(s.bastions[0].decision).toBeNull();
  });

  it('treasure lands in the Bastion stores', () => {
    let s = keep();
    s.bastions[0].maintain = true;
    s = turn(s, 0.995);
    expect(stash(s).length).toBe(1);
  });

  it('a Long Rest at the Bastion grants facility Charms', () => {
    let s = keep();
    s.bastions[0].facilities.push(fac('Sanctuary'));
    s.minutes = 22 * 60;
    s = E.longRest(s, ctx(), true);
    expect(s.characters[0].resources.some((r) => r.name === 'Sanctuary Charm')).toBe(true);
  });
});

describe('commercial Bastion facilities', () => {
  it('keeps Gaming Hall payments in the linked business ledger exactly once', () => {
    let s = keep();
    const site = { bastionId: s.bastions[0].id, facilityId: 'Gaming Hall' };
    s.bastions[0].facilities.push(fac('Gaming Hall', { size: 'vast', order: 'Trade', plan: { option: 'gamble' } }));
    const registered = E.linkFacilityBusiness(s, ctx(), site, 'The Lucky Keep', 5);
    expect(E.linkFacilityBusiness(registered, ctx(), site, 'Duplicate', 5).businesses).toHaveLength(1);
    let ordinary = turn(turn(structuredClone(registered)), 0.1);
    const unlinked = turn(turn(s), 0.1);
    expect(ordinary.characters[0].gp).toBe(unlinked.characters[0].gp);
    expect(ordinary.businesses[0]).toMatchObject({ netGp: 10, bastionTradeGp: 10, daysWorked: 0 });
    ordinary.businesses[0].daysWorked = 1;
    ordinary = E.settleBusiness(ordinary, ctx(0.99), ordinary.businesses[0].id);
    expect(ordinary.characters[0].gp).toBe(5010.5); // 10 GP from orders, 0.50 GP of remaining profit.
    ordinary.bastions[0].distanceMiles = 20;
    expect(E.runBusiness(ordinary, ctx(), ordinary.businesses[0].id, 1).dayIndex).toBe(ordinary.dayIndex);
  });

  it('uses a facility as a franchise branch and posts purchase and sale cash only once', () => {
    let s = keep();
    s.settings.encounters = false;
    const site = { bastionId: s.bastions[0].id, facilityId: 'Storehouse' };
    s.bastions[0].facilities.push(fac('Storehouse', { order: 'Trade', plan: { option: 'buy', gp: 100 } }));
    s = E.addBusiness(s, ctx(), 'Trading Company', s.characters[0].id, 2);
    const id = s.businesses[0].id;
    s = E.startFranchise(s, ctx(), id, 2, 120);
    s = E.linkFacilityBusiness(s, ctx(), site, 'Keep outlet', 120, id);
    expect(E.operatingFranchiseBase(s, s.businesses[0])).toBe(360);
    s = turn(s, 0.1);
    expect(s.businesses[0].netGp).toBe(-100);
    s.bastions[0].facilities.find((f) => f.id === site.facilityId)!.plan = { option: 'sell', gp: 100 };
    s = turn(s, 0.1);
    s = turn(s, 0.1);
    expect(s.businesses[0]).toMatchObject({ netGp: 20, bastionTradeGp: 20, franchise: { bastionTradeGp: 20 } });
    expect(s.characters[0].gp).toBe(5020);

    const close = s.businesses[0].franchise!.nextCloseDay;
    s.dayIndex = close - 1;
    s.minutes = 1439;
    s = E.advance(s, ctx(0.99), 1); // 180 GP profit, including the 20 GP already paid.
    expect(s.characters[0].gp).toBe(5180);
    expect(s.businesses[0].franchise?.lastResult).toContain('from Bastion orders already posted');
    expect(s.businesses[0].franchise?.bastionTradeGp).toBeUndefined();

    s.bastions[0].abandoned = true;
    expect(E.operatingFranchiseBase(s, s.businesses[0])).toBe(180);
  });

  it('does not charge new monthly overhead when the only site has closed', () => {
    let s = keep(13);
    const site = { bastionId: s.bastions[0].id, facilityId: 'Pub' };
    s.bastions[0].facilities.push(fac('Pub', { order: 'Research' }));
    s = E.linkFacilityBusiness(s, ctx(), site, 'The Sleepy Dragon', 5);
    s = E.startFranchise(s, ctx(), s.businesses[0].id, 1, 120);
    s.bastions[0].abandoned = true;
    s.dayIndex = s.businesses[0].franchise!.nextCloseDay - 1;
    s.minutes = 1439;
    s = E.advance(s, ctx(0), 1);
    expect(s.characters[0].gp).toBe(5000);
    expect(s.businesses[0].franchise?.lastResult).toContain('All facilities closed');
  });
});
