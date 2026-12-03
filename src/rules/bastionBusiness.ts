import { defaultSize, SIZE_SQUARES, type FacilitySize } from './bastion';
import { GAMING_HALL_WEEKLY_AVERAGE, stableMarkup, storehouseLimit, storehouseMarkup } from './bastionOrders';

/** Suggested commercial uses. Daily costs are app defaults drawn from comparable businesses. */
export const BASTION_ENTERPRISES: Readonly<Record<string, { gpPerDay: number; gpPerMonth: number }>> = {
  'Gaming Hall': { gpPerDay: 5, gpPerMonth: 120 },
  Pub: { gpPerDay: 5, gpPerMonth: 120 },
  Storehouse: { gpPerDay: 2, gpPerMonth: 120 },
  Stable: { gpPerDay: 2, gpPerMonth: 120 },
  Theater: { gpPerDay: 5, gpPerMonth: 120 },
  Guildhall: { gpPerDay: 5, gpPerMonth: 120 },
  Smithy: { gpPerDay: 2, gpPerMonth: 120 },
  Workshop: { gpPerDay: 2, gpPerMonth: 120 },
  Garden: { gpPerDay: 0.5, gpPerMonth: 20 },
  Greenhouse: { gpPerDay: 0.5, gpPerMonth: 20 },
  Laboratory: { gpPerDay: 2, gpPerMonth: 120 },
  Scriptorium: { gpPerDay: 2, gpPerMonth: 120 },
  'Kundarak Vault': { gpPerDay: 2, gpPerMonth: 120 },
  'Inquisitive Agency': { gpPerDay: 2, gpPerMonth: 120 },
  "Artificer's Forge": { gpPerDay: 2, gpPerMonth: 120 },
  Museum: { gpPerDay: 5, gpPerMonth: 120 },
  'Zhentarim Travel Station': { gpPerDay: 10, gpPerMonth: 250 },
};

export const BUSINESS_FOOTPRINTS = [
  { value: 'cramped', label: 'Modest (¼ of a standard facility)' },
  { value: 'roomy', label: 'Standard (one facility)' },
  { value: 'vast', label: 'Expanded (2¼ facilities)' },
] as const;

export interface BastionBusinessSite {
  bastionId: string;
  facilityId: string;
}

export function businessFacilityKind(kind: string): string {
  if (Object.hasOwn(BASTION_ENTERPRISES, kind)) return kind;
  if (/market stall|shop|trading post/i.test(kind)) return 'Storehouse';
  if (/inn|tavern|lodge|temple|abbey|shrine|estate|manor/i.test(kind)) return 'Pub';
  if (/farm/i.test(kind)) return 'Garden';
  if (/smithy|workshop/i.test(kind)) return 'Workshop';
  return 'Storehouse';
}

/** A free-standing business's default footprint is equivalent to one published facility. */
export function businessScale(size: FacilitySize, baseline: FacilitySize = 'roomy'): number {
  return SIZE_SQUARES[size] / SIZE_SQUARES[baseline];
}

export function facilityBusinessDefaults(kind: string, size?: FacilitySize) {
  const facility = businessFacilityKind(kind);
  const preset = BASTION_ENTERPRISES[facility];
  const scale = size ? businessScale(size, defaultSize(facility)) : 1;
  return {
    gpPerDay: Math.round(preset.gpPerDay * scale * 100) / 100,
    gpPerMonth: Math.round(preset.gpPerMonth * scale * 100) / 100,
  };
}

export function businessWeeklyBenchmark(kind: string, scale = 1): number {
  const facility = businessFacilityKind(kind);
  const stock = storehouseLimit(5);
  // One starting Storehouse trade lot is the common yardstick for goods and services.
  const typical = stock * storehouseMarkup(5);
  const value = facility === 'Gaming Hall' ? GAMING_HALL_WEEKLY_AVERAGE
    : facility === 'Stable' || facility === 'Kundarak Vault' ? stock * stableMarkup(9)
      : typical;
  return Math.round(value * scale * 100) / 100;
}
