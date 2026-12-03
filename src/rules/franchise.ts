import type { BastionBusinessSite } from './bastionBusiness';
import { dateFromIndex } from './calendar';
import { die, type Rng } from './dice';
import type { State } from '../state/types';

export type FranchiseRank = 1 | 2 | 3 | 4;
export const FRANCHISE_RANKS: Record<FranchiseRank, number> = { 1: 1, 2: 1.5, 3: 3, 4: 5 };
export const FRANCHISE_SITE_COSTS = [
  { label: 'Wagon or carriage', gp: 15 },
  { label: 'Farm or rural enterprise', gp: 20 },
  { label: 'Settlement enterprise', gp: 120 },
  { label: 'Sailing ship', gp: 200 },
  { label: 'Remote enterprise', gp: 250 },
  { label: 'Estate, manor or fortified tower', gp: 350 },
  { label: 'Airship', gp: 800 },
  { label: 'Walking statue or magic locomotive', gp: 1000 },
  { label: 'Keep or small castle', gp: 3000 },
  { label: 'Large castle or palace', gp: 12000 },
];

export interface Franchise {
  rank: FranchiseRank;
  sites: { id: string; name: string; gp: number; facilitySite?: BastionBusinessSite }[];
  bastionTradeGp?: number;
  bastionMarginGp?: number;
  /** Staff whose pay is included in the monthly baseline. */
  staff?: { id: string; name: string }[];
  nextCloseDay: number;
  work: { day: number; workerId: string }[];
  adjustment: number;
  arrearsGp: number;
  missedPayments: number;
  losingCustomers?: boolean;
  lastResult?: string;
  complication?: string;
}

export function franchiseRank(level: number): FranchiseRank {
  return level >= 17 ? 4 : level >= 11 ? 3 : level >= 5 ? 2 : 1;
}

export function suggestedFranchiseCost(kind: string, gpPerDay: number): number {
  if (/airship/i.test(kind)) return 800;
  if (/sailing ship/i.test(kind)) return 200;
  if (/farm/i.test(kind)) return 20;
  if (/estate|manor|fortified tower|tower, fortified/i.test(kind)) return 350;
  if (/large castle|palace/i.test(kind)) return 12000;
  if (/keep|small castle/i.test(kind)) return 3000;
  if (/roadside|trading post|outpost|roadhouse|lighthouse/i.test(kind)) return 250;
  if (/shop|inn|tavern|guildhall|market stall|workshop/i.test(kind)) return 120;
  return Math.round(gpPerDay * 3000) / 100;
}

export function nextFranchiseClose(s: Pick<State, 'calendar' | 'startYear'>, day: number): number {
  let date = dateFromIndex(s.calendar, s.startYear, day);
  // Intercalary festivals are not billing months.
  while (date.month.festival) {
    day += date.month.days - date.day + 1;
    date = dateFromIndex(s.calendar, s.startYear, day);
  }
  return day + date.month.days - date.day + 1;
}

export function franchiseBase(franchise: Franchise): number {
  return franchise.sites.reduce((sum, site) => sum + site.gp, 0) * FRANCHISE_RANKS[franchise.rank];
}

const CHANGES = [150, 125, 100, 50, 0, -50, -100, -110, -125, -150];

export const FRANCHISE_COMPLICATIONS = [
  'A rival starts competing for customers.',
  'Backers demand a restructuring or a staff training initiative.',
  'A patron pressures the franchise to take on a dubious job.',
  'Customers are disappearing. Rolls take a −5 penalty until the cause is resolved.',
  'Staff discover signs of sabotage.',
  'Staff demand higher wages and threaten a strike.',
];

export function rollFranchise(rng: Rng, base: number, days: number, adjustment: number, penalty: number) {
  const roll = die(100, rng);
  const total = roll + days - penalty;
  const change = CHANGES[Math.min(9, Math.max(0, Math.ceil(total / 10) - 1))] + adjustment;
  const balance = Math.round(base * (100 + change)) / 100;
  const complication = total <= 30 ? die(6, rng) : null;
  return { roll, total, change, balance, complication };
}
