import { describe, expect, it } from 'vitest';
import * as E from './engine';
import { createDefaultState, newCharacter } from './defaults';
import { getState, importState, undo } from './store';
import type { State } from './types';
import { canTame, charmSpellsFor, currentDC, dayOutcome, influenceDC, missedDays, NO_AIDS, sessionAttitude, sessionResult, tameCheck, tameDC, trainingNeeded, trustNeeded, bigEnoughToRide, type TamerFacts } from '../rules/taming';

const ctx = (v = 0.5): E.Ctx => ({ rng: () => v });
const NAT20 = ctx(0.999);
const NAT1 = ctx(0);
const none = NO_AIDS;
const wolf: E.NewTame = { name: 'Ash', creature: 'Wolf', type: 'beast', size: 'Medium', int: 3, cr: '1/4', speed: 40, movement: 'land' };
const griffon: E.NewTame = { name: 'Talon', creature: 'Griffon', type: 'monstrosity', size: 'Large', int: 2, cr: '2', speed: 30, movement: 'fly' };

function fresh(patch: (s: State) => void = () => {}): State {
  const s = createDefaultState(() => 0);
  s.weather = { ...s.weather, high: 60, low: 45, wind: 'none', precip: 'none' };
  s.settings.encounters = false;
  s.settings.sleepDeprivation = false;
  s.characters = [newCharacter({ name: 'Ranger', wisMod: 2, level: 5, skillProfs: ['Animal Handling'], needsFood: false, needsWater: false, tasks: [] })];
  s.stores = { foodLb: 0, waterGal: 0, foodRawLb: 100, waterUnsafeGal: 0 };
  s.minutes = 8 * 60;
  s.log = [];
  patch(s);
  return s;
}
const nextDay = (s: State): State => ({ ...s, dayIndex: s.dayIndex + 1 });
const begin = (t: E.NewTame = wolf): State => {
  const s = fresh();
  return E.approachCreature(s, NAT20, t, s.characters[0].id, none);
};

describe('taming rules', () => {
  it('follows the 2024 Influence DC and limits taming to dim Beasts and Monstrosities', () => {
    expect(influenceDC(3)).toBe(15);
    expect(influenceDC(17)).toBe(17);
    expect(tameDC(3, '1/4')).toBe(15);
    expect(tameDC(2, '2')).toBe(17);
    expect(tameDC(2, '6')).toBe(20);
    expect(canTame('beast', 3).ok).toBe(true);
    expect(canTame('Monstrosity', 5).ok).toBe(true);
    expect(canTame('monstrosity', 6).ok).toBe(false);
    expect(canTame('dragon', 2).ok).toBe(false);
  });

  it('scales the work by Challenge Rating and cleverness', () => {
    expect(trustNeeded('1/4', 3)).toBe(3);
    expect(trustNeeded('1', 3)).toBe(5);
    expect(trustNeeded('2', 4)).toBe(9);
    expect(trainingNeeded('2', 2)).toBe(4);
  });

  it('reads results, missed days and rider size', () => {
    expect(sessionResult(20, 5, 15)).toBe('great');
    expect(sessionResult(12, 15, 15)).toBe('success');
    expect(sessionResult(8, 11, 15)).toBe('fail');
    expect(sessionResult(5, 10, 15)).toBe('setback');
    expect(missedDays(3, 4)).toBe(0);
    expect(missedDays(3, 6)).toBe(2);
    expect(bigEnoughToRide('Large', 'Medium')).toBe(true);
    expect(bigEnoughToRide('Medium', 'Medium')).toBe(false);
  });
});

describe('taming a wild creature', () => {
  it('starts bonding on a successful approach', () => {
    const s = fresh();
    const n = E.approachCreature(s, NAT20, wolf, s.characters[0].id, none);
    expect(n.taming).toMatchObject([{ name: 'Ash', stage: 'bonding', trust: 0, needed: 3 }]);
    expect(n.minutes).toBe(s.minutes + 10);
  });

  it('refuses when Unwilling, and rolls with Disadvantage when Hostile (2024 PHB)', () => {
    const s = fresh();
    expect(E.approachCreature(s, NAT20, wolf, s.characters[0].id, { ...none, unwilling: true }).taming ?? []).toHaveLength(0);
    const h = E.approachCreature(s, NAT20, wolf, s.characters[0].id, { ...none, attitude: 'hostile' });
    expect(h.taming).toHaveLength(1);
    expect(h.log.some((l) => /Disadvantage/.test(l.text))).toBe(true);
  });

  it('raises a young creature without an approach, in half the time', () => {
    const s = fresh();
    const n = E.raiseYoung(s, ctx(), griffon, s.characters[0].id);
    expect(n.taming).toMatchObject([{ stage: 'bonding', needed: 4, raised: true }]);
    expect(n.minutes).toBe(s.minutes);
  });

  it('grants Warrior levels once an eligible creature finishes combat commands', () => {
    let s = begin();
    const id = s.taming![0].id;
    s = { ...s, taming: [{ ...s.taming![0], trust: 2 }] };
    s = E.tameSession(s, NAT20, id, none);
    const mountId = s.taming![0].mountId;
    expect(s.characters.find((c) => c.id === mountId)?.sidekick).toBeUndefined();
    s = E.startTraining(s, ctx(), id, 'commands');
    s = E.tameSession(nextDay(s), NAT20, id, none);
    expect(s.characters.find((c) => c.id === mountId)).toMatchObject({ level: 5, sidekick: { cls: 'warrior', cr: '1/4' } });
  });

  it('makes the tamer wait a day after a near miss, and loses the creature on a bad miss', () => {
    const s = fresh((d) => (d.characters[0].wisMod = 4));
    // d20 = 7 + 4 + 3 = 14 against DC 15: a near miss.
    const near = E.approachCreature(s, ctx(0.3), wolf, s.characters[0].id, none);
    expect(near.taming).toMatchObject([{ stage: 'wary' }]);
    expect(E.approachCreature(near, NAT20, wolf, s.characters[0].id, none).taming).toMatchObject([{ stage: 'wary' }]);
    const later = nextDay(near);
    expect(E.approachCreature(later, NAT20, wolf, s.characters[0].id, none).taming).toMatchObject([{ stage: 'bonding' }]);
    expect(E.approachCreature(s, NAT1, wolf, s.characters[0].id, none).taming).toHaveLength(0);
  });

  it('wins it over with daily sessions, feeding it, and adds it to the party', () => {
    let s = begin();
    const id = s.taming![0].id;
    s = E.tameSession(s, ctx(0.7), id, none);
    expect(s.taming![0].trust).toBe(1);
    expect(s.stores.foodRawLb).toBe(99);
    // Only once a day.
    expect(E.tameSession(s, NAT20, id, none).taming![0].trust).toBe(1);
    s = E.tameSession(nextDay(s), NAT20, id, none);
    expect(s.taming![0]).toMatchObject({ stage: 'tamed', trust: 3 });
    const m = s.characters.find((c) => c.kind === 'mount')!;
    expect(m).toMatchObject({ name: 'Ash', species: 'Wolf', size: 'Medium', speed: 40, tamed: { trained: [] } });
    expect(s.taming![0].mountId).toBe(m.id);
  });

  it('loses trust for missed days and lets it go after three bad days', () => {
    let s = begin();
    const id = s.taming![0].id;
    s = E.tameSession(s, NAT20, id, none);
    expect(s.taming![0].trust).toBe(2);
    s = E.tameSession({ ...s, dayIndex: s.dayIndex + 2 }, ctx(0.3), id, none);
    expect(s.taming![0].trust).toBe(1);
    expect(E.tameSession({ ...s, dayIndex: s.dayIndex + 4 }, NAT20, id, none).taming).toHaveLength(0);
    let b = begin();
    const bid = b.taming![0].id;
    for (let i = 0; i < 2; i++) b = E.tameSession(nextDay(b), NAT1, bid, none);
    expect(b.taming![0].fails).toBe(2);
    b = E.tameSession(nextDay(b), NAT1, bid, none);
    expect(b.taming).toHaveLength(0);
  });

  it('trains a tamed creature to accept a rider if it is big enough', () => {
    let s = begin(griffon);
    const id = s.taming![0].id;
    s = { ...s, taming: [{ ...s.taming![0], trust: 6 }] };
    s = E.tameSession(s, NAT20, id, none);
    expect(s.taming![0].stage).toBe('tamed');
    s = E.startTraining(s, ctx(), id, 'mount');
    expect(s.taming![0].training).toMatchObject([{ kind: 'mount', needed: 4 }]);
    for (let i = 0; i < 2; i++) s = E.tameSession(nextDay(s), NAT20, id, none);
    expect(s.taming![0].trained).toEqual(['mount']);
    expect(s.characters.find((c) => c.name === 'Talon')!.tamed!.trained).toEqual(['mount']);
    expect(s.log.some((l) => /Exotic Saddle/.test(l.text))).toBe(true);
    // A Medium wolf can't carry a Medium rider.
    let w = begin();
    w = { ...w, taming: [{ ...w.taming![0], stage: 'tamed' }] };
    expect(E.startTraining(w, ctx(), w.taming![0].id, 'mount').taming![0].training).toBeUndefined();
  });

  it('does nothing when switched off', () => {
    const s = fresh((d) => (d.settings.taming = false));
    expect(E.approachCreature(s, NAT20, wolf, s.characters[0].id, none).taming ?? []).toHaveLength(0);
  });
});

describe('workarounds and shortcuts', () => {
  const me: TamerFacts = { wisMod: 1, chaMod: 4, pb: 3, exhaustion: 0, animalHandling: false, persuasion: true, performance: false, feats: [], species: 'Human', level: 5 };
  const beast = { type: 'beast', int: 3, movement: 'land' as const };
  const monster = { type: 'monstrosity', int: 2, movement: 'land' as const };

  it('uses Animal Handling, or Persuasion once Speak with Animals lets it understand', () => {
    expect(tameCheck(me, beast, NO_AIDS)).toMatchObject({ skill: 'Wisdom (Animal Handling)', bonus: 1, mode: 'normal' });
    expect(tameCheck(me, beast, { ...NO_AIDS, speaking: true })).toMatchObject({ skill: 'Charisma (Persuasion)', bonus: 7 });
    // Speak with Animals only reaches Beasts.
    expect(tameCheck(me, monster, { ...NO_AIDS, speaking: true }).skill).toBe('Wisdom (Animal Handling)');
  });

  it('applies attitudes, Charmed, Help and Enhance Ability as Advantage, and they cancel with Disadvantage', () => {
    expect(tameCheck(me, beast, { ...NO_AIDS, attitude: 'friendly' }).mode).toBe('advantage');
    expect(tameCheck(me, beast, { ...NO_AIDS, attitude: 'hostile' }).mode).toBe('disadvantage');
    expect(tameCheck(me, beast, { ...NO_AIDS, charmed: true, threatened: true }).mode).toBe('normal');
    expect(tameCheck(me, beast, { ...NO_AIDS, helped: true }).mode).toBe('advantage');
    expect(tameCheck(me, beast, { ...NO_AIDS, enhance: true }).mode).toBe('advantage');
    expect(tameCheck(me, beast, { ...NO_AIDS, unwilling: true }).ok).toBe(false);
  });

  it('counts the Bastion Stable for Beasts only, and Guidance as a d4', () => {
    expect(tameCheck(me, beast, { ...NO_AIDS, stable: true }).mode).toBe('advantage');
    expect(tameCheck(me, monster, { ...NO_AIDS, stable: true }).mode).toBe('normal');
    expect(tameCheck(me, beast, { ...NO_AIDS, guidance: true }).dice).toEqual([4]);
  });

  it('reads feats and species from the sheet', () => {
    expect(tameCheck({ ...me, feats: ['Enclave Magic'] }, beast, NO_AIDS).mode).toBe('advantage');
    expect(tameCheck({ ...me, feats: ['Enclave Magic'] }, monster, NO_AIDS).mode).toBe('normal');
    expect(tameCheck({ ...me, feats: ['Mark of Handling'] }, monster, NO_AIDS).dice).toEqual([4]);
    expect(tameCheck({ ...me, feats: ['Mark of Handling', 'Greater Mark of Handling'] }, monster, NO_AIDS).dice).toEqual([6]);
    const firbolg = tameCheck({ ...me, species: 'Firbolg' }, beast, NO_AIDS);
    expect(firbolg).toMatchObject({ skill: 'Charisma (Persuasion)', mode: 'advantage' });
    expect(tameCheck({ ...me, species: 'Sea Elf' }, { ...beast, movement: 'swim' }, NO_AIDS).skill).toBe('Charisma (Persuasion)');
  });

  it('turns Friendly halfway to tamed, and lists charm spells that work', () => {
    expect(sessionAttitude(1, 5, false)).toBe('indifferent');
    expect(sessionAttitude(3, 5, false)).toBe('friendly');
    expect(sessionAttitude(0, 5, true)).toBe('friendly');
    expect(charmSpellsFor(beast, me).join()).toMatch(/Animal Friendship.*Charm Monster.*Awaken/);
    expect(charmSpellsFor(monster, me).join()).not.toMatch(/Animal Friendship/);
    expect(charmSpellsFor(monster, { ...me, feats: ['Mark of Handling'] }).join()).toMatch(/Animal Friendship/);
  });

  it('lists who can Help: Animal Handling proficiency or a groom', () => {
    const s = fresh((d) => {
      d.characters.push(newCharacter({ name: 'Bard', skillProfs: ['Animal Handling'], tasks: [] }), newCharacter({ name: 'Wizard', skillProfs: [], tasks: [] }));
    });
    expect(E.tameHelpers(s, s.characters[0].id).map((h) => h.name)).toEqual(['Bard']);
  });
});

describe('working together and getting easier', () => {
  it('lowers the DC with trust to the same floor for creatures of any CR', () => {
    expect(currentDC(2, '2', 0)).toBe(17);
    expect(currentDC(2, '2', 3)).toBe(14);
    expect(currentDC(2, '2', 7, 2)).toBe(10);
    expect(currentDC(2, '6', 14)).toBe(10);
  });

  it('adds everyone’s results, capped at +3 and −1 a day; a day is bad only if nobody succeeded', () => {
    expect(dayOutcome(['success', 'success'])).toEqual({ gain: 2, bad: false });
    expect(dayOutcome(['great', 'great', 'success'])).toEqual({ gain: 3, bad: false });
    expect(dayOutcome(['setback', 'setback'])).toEqual({ gain: -1, bad: true });
    expect(dayOutcome(['success', 'setback'])).toEqual({ gain: 0, bad: false });
    expect(dayOutcome(['fail'])).toEqual({ gain: 0, bad: true });
  });

  it('lets co-trainers roll in the same hour', () => {
    let s = begin(griffon);
    s = { ...s, characters: [...s.characters, newCharacter({ name: 'Bard', wisMod: 1, level: 5, skillProfs: ['Animal Handling'], tasks: [] })] };
    const id = s.taming![0].id;
    // Both co-trainers succeed against the higher DC.
    const n = E.tameSession(s, ctx(0.9), id, NO_AIDS, [s.characters[1].id]);
    expect(n.taming![0].trust).toBe(2);
    expect(n.minutes).toBe(s.minutes + 60);
    expect(n.stores.foodRawLb).toBe(96);
    expect(n.log.some((l) => /Ranger, Bard work with Talon/.test(l.text) && /DC 15/.test(l.text))).toBe(true);
  });

  it('makes the next session easier as trust builds', () => {
    let s = begin(griffon);
    const id = s.taming![0].id;
    // d20 = 11 + 5 = 16: fails at DC 17 and passes at DC 16.
    expect(E.tameSession(s, ctx(0.5), id, NO_AIDS).taming![0].trust).toBe(0);
    s = { ...s, taming: [{ ...s.taming![0], trust: 1 }] };
    expect(E.tameSession(s, ctx(0.5), id, NO_AIDS).taming![0].trust).toBe(2);
  });
});

it('keeps a high-CR companion in encounters without recruiting it as a fighter', () => {
  let s = begin(griffon);
  const target = s.taming![0];
  target.trust = target.needed - 1;
  s = E.tameSession(s, NAT20, target.id, none);
  const mountId = s.taming![0].mountId!;
  expect(s.characters.find((c) => c.id === mountId)?.tamed?.cr).toBe('2');
  s = E.releaseTame(s, ctx(), target.id);
  s = E.makeSidekick(s, ctx(), mountId, 'warrior', 'attacker', '1/2', false);
  expect(s.characters.find((c) => c.id === mountId)?.sidekick).toBeUndefined();
  s = E.rollRandomEncounter(s, NAT1, 'camp');
  expect(s.tacticalEncounter?.participants.find((p) => p.id === mountId)).toMatchObject({ side: 'party', fightsForParty: false });
});

it('leaves an eligible mount’s stats intact until it completes combat training', () => {
  let s = begin({ ...wolf, creature: 'Elk', size: 'Large' });
  const target = s.taming![0];
  target.trust = target.needed - 1;
  s = E.tameSession(s, NAT20, target.id, none);
  const mountId = s.taming![0].mountId!;
  const hp = s.characters.find((c) => c.id === mountId)!.maxHp;
  s = E.startTraining(s, ctx(), target.id, 'mount');
  s = E.tameSession(nextDay(s), ctx(0.7), target.id, none);
  s = E.startTraining(s, ctx(), target.id, 'commands');
  s = E.startTraining(s, ctx(), target.id, 'mount');
  expect(s.taming![0].training).toMatchObject([{ kind: 'mount', progress: 1 }, { kind: 'commands', progress: 0 }]);
  const before = s;
  s = E.tameSession(nextDay(s), ctx(0.7), target.id, none);
  expect(s.minutes).toBe(before.minutes + 60);
  expect(s.stores.foodRawLb).toBe(before.stores.foodRawLb - 4);
  expect(s.taming![0].training).toEqual([{ kind: 'commands', progress: 1, needed: 2 }]);
  expect(E.tameSession(s, NAT20, target.id, none).taming![0].training).toEqual(s.taming![0].training);
  expect(s.characters.find((c) => c.id === mountId)).toMatchObject({ maxHp: hp, tamed: { trained: ['mount'] } });
  expect(s.characters.find((c) => c.id === mountId)?.sidekick).toBeUndefined();
  const mounted = E.rollRandomEncounter(s, NAT1, 'camp');
  expect(mounted.tacticalEncounter?.participants.find((p) => p.id === mountId)?.fightsForParty).toBe(false);
  s = E.tameSession(nextDay(s), NAT20, target.id, none);
  expect(s.characters.find((c) => c.id === mountId)?.tamed?.trained).toEqual(['mount', 'commands']);
  expect(s.characters.find((c) => c.id === mountId)?.sidekick?.cls).toBe('warrior');
  const recruited = E.rollRandomEncounter(s, NAT1, 'camp');
  expect(recruited.tacticalEncounter?.participants.find((p) => p.id === mountId)?.fightsForParty).toBe(true);
});

it('preserves training progress when importing a save with one active goal', () => {
  const s = begin(griffon);
  const target = s.taming![0];
  const save = { ...s, taming: [{ ...target, stage: 'tamed', training: { kind: 'mount', progress: 2, needed: 4 } }] };
  expect(importState(save)).toBe(true);
  try {
    expect(getState().taming![0].training).toEqual([{ kind: 'mount', progress: 2, needed: 4 }]);
  } finally {
    undo();
  }
});

it('upgrades a saved combat-trained companion only once', () => {
  const s = fresh();
  s.characters.push(newCharacter({ kind: 'mount', name: 'Ash', tamed: { cr: '1/4', tamerId: s.characters[0].id, trained: ['commands'] } }));
  expect(E.initializeTamedSidekicks(s, ctx())).toBe(true);
  expect(s.characters[1].sidekick?.cls).toBe('warrior');
  const hp = s.characters[1].maxHp;
  expect(E.initializeTamedSidekicks(s, ctx())).toBe(false);
  expect(s.characters[1].maxHp).toBe(hp);
});
