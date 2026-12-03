/**
 * Rivals (Xanathar's Guide to Everything, "Downtime Revisited"): NPCs who work against the characters while
 * they're busy between adventures. A rival's goals and assets inform plans that the DM can bring into play.
 * The rival ideas are paraphrased from the book. The prompts are examples for the tracker.
 */
export const RIVAL_IDEAS = [
  'A tax collector sure the party dodges its fees',
  'A politician who thinks the party causes more trouble than it solves',
  'A high priest who feels the party dims the temple’s glory',
  'A wizard who blames the party for recent troubles',
  'A rival adventuring company',
  'A bard who loves a good scandal',
  'A childhood rival or a feuding clan',
  'A scorned relative',
  'A merchant who blames the party for lost business',
  'An ambitious newcomer out to make a name',
  'Kin or allies of a defeated enemy',
  'An official trying to restore a tarnished reputation',
  'A deadly foe posing as a social rival',
  'A fiend tempting the party toward evil',
  'A spurned admirer',
  'An opportunist looking for a scapegoat',
  'A treacherous noble plotting revolt',
  'A would-be tyrant who tolerates no opposition',
  'An exiled noble seeking revenge',
  'A corrupt official afraid of exposure',
];

export const RIVAL_SCOPES = { trade: 'Trade rival', personal: 'Personal foe', campaign: 'Campaign antagonist' } as const;
export type RivalScope = keyof typeof RIVAL_SCOPES;
export type RivalMoveMode = 'background' | 'scene';

export interface RivalMove {
  at: number;
  text: string;
  mode: RivalMoveMode;
  outcome?: string;
}

export const RIVAL_PROMPTS: Record<RivalScope, string[]> = {
  trade: [
    'Offer a supplier better terms in exchange for an exclusive contract.',
    'Challenge the party for a license, market stall, or guild contract.',
    'Call in a favor to sway customers or inspectors.',
    'Offer a truce if the party yields a particular market.',
  ],
  personal: [
    'Lean on a shared contact for information about the party.',
    'Discredit an ally to draw the characters into an argument.',
    'Force a confrontation over an old grievance.',
    'Exploit an opening created by an unrelated event.',
  ],
  campaign: [
    'Recruit a faction whose support is needed for the plan.',
    'Secure a site, relic, or pledge needed for the next operation.',
    'Exploit a crisis to drive apart the characters’ allies.',
    'Attempt the decisive move once its prerequisites are in place.',
  ],
};
