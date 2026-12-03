export type UnitSystem = 'metric' | 'imperial';

const UNITS = {
  '°F': { label: '°C', scale: 5 / 9, offset: 32, digits: 1 },
  deltaF: { label: '°C', scale: 5 / 9, offset: 0, digits: 1 },
  ft: { label: 'm', scale: 0.3048, offset: 0, digits: 2 },
  in: { label: 'cm', scale: 2.54, offset: 0, digits: 1 },
  miles: { label: 'km', scale: 1.609344, offset: 0, digits: 2 },
  mph: { label: 'km/h', scale: 1.609344, offset: 0, digits: 2 },
  lb: { label: 'kg', scale: 0.45359237, offset: 0, digits: 2 },
  gal: { label: 'L', scale: 3.785411784, offset: 0, digits: 2 },
  pt: { label: 'L', scale: 0.473176473, offset: 0, digits: 2 },
} as const;

export type Measurement = keyof typeof UNITS;

export function measurementLabel(unit: Measurement, system: UnitSystem): string {
  return system === 'metric' ? UNITS[unit].label : unit === 'deltaF' ? '°F' : unit;
}

export function displayMeasurement(value: number, unit: Measurement, system: UnitSystem): number {
  if (system === 'imperial') return value;
  const { scale, offset, digits } = UNITS[unit];
  const displayed = Number(((value - offset) * scale).toFixed(digits));
  return Object.is(displayed, -0) ? 0 : displayed;
}

export function rulesMeasurement(value: number, unit: Measurement, system: UnitSystem): number {
  if (system === 'imperial') return value;
  const { scale, offset } = UNITS[unit];
  return Number((value / scale + offset).toFixed(8));
}

export function formatMeasurement(value: number, unit: Measurement, system: UnitSystem): string {
  const label = system === 'imperial' && unit === 'miles' && Math.abs(value) === 1 ? 'mile' : measurementLabel(unit, system);
  return `${displayMeasurement(value, unit, system)}${label.startsWith('°') ? '' : ' '}${label}`;
}

const TEXT_UNITS: Record<string, Measurement> = {
  '°F': '°F', ft: 'ft', foot: 'ft', feet: 'ft', inch: 'in', inches: 'in',
  mi: 'miles', mile: 'miles', miles: 'miles', mph: 'mph', lb: 'lb', lbs: 'lb', pound: 'lb', pounds: 'lb',
  gal: 'gal', gallon: 'gal', gallons: 'gal', pt: 'pt', pint: 'pt', pints: 'pt',
};

/** Present measurements in existing rules text and log entries, including saved entries. */
export function formatMeasurementText(text: string, system: UnitSystem): string {
  if (system === 'imperial') return text;
  return text.replace(
    /(?<![\w.,+/])([−+-]?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?|¼|½|¾)(?:\/([−+-]?\d+(?:\.\d+)?))?([ -]?)(°F|mph|miles?|mi|feet|foot|ft|inches|inch|pounds?|lbs?|gallons?|gal|pints?|pt)\b/g,
    (match: string, first: string, second: string | undefined, separator: string, symbol: string, index: number) => {
      const prefix = text.slice(0, index);
      const suffix = text.slice(index + match.length);
      if (/\b\d*d\d+\s*[+-]\s*$/i.test(prefix)) return match;
      const temperatureChange = symbol === '°F' && (/\b(?:by|adds|altitude)\s*$/i.test(prefix) || /^\s*(?:lower|warmer|colder|cooler|higher)\b/i.test(suffix));
      const unit = temperatureChange ? 'deltaF' : TEXT_UNITS[symbol];
      const number = (raw: string) => raw === '¼' ? 0.25 : raw === '½' ? 0.5 : raw === '¾' ? 0.75 : Number(raw.replaceAll(',', '').replace('−', '-'));
      const label = second === undefined ? formatMeasurement(number(first), unit, system)
        : `${displayMeasurement(number(first), unit, system)}/${formatMeasurement(number(second), unit, system)}`;
      return separator === '-' && !label.includes('°') ? label.replace(' ', '-') : label;
    },
  );
}
