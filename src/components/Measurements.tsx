import type { ComponentProps } from 'react';
import { useGame } from '../state/store';
import { displayMeasurement, formatMeasurement, formatMeasurementText, measurementLabel, rulesMeasurement, type Measurement } from '../rules/units';
import { fmtWater } from '../rules/survival';
import { Num } from './common';

export function useUnits() {
  const system = useGame().settings.units;
  return {
    system,
    water: (pints: number) => system === 'metric' ? formatMeasurement(pints, 'pt', system) : fmtWater(pints),
    measure: (value: number, unit: Measurement) => formatMeasurement(value, unit, system),
    amount: (value: number, unit: Measurement) => displayMeasurement(value, unit, system),
    unitLabel: (unit: Measurement) => measurementLabel(unit, system),
    measureText: (text: string) => formatMeasurementText(text, system),
  };
}

export function MeasureInput({ unit, value, onChange, min, max, step, suffix, ...props }: ComponentProps<typeof Num> & { unit: Measurement }) {
  const { system, amount, unitLabel } = useUnits();
  const lower = min == null ? undefined : amount(min, unit);
  const upper = max == null ? undefined : amount(max, unit);
  return <Num
    {...props}
    key={system}
    value={amount(value, unit)}
    min={lower}
    max={upper}
    step={system === 'metric' ? 'any' : step}
    suffix={suffix ? `${unitLabel(unit)} ${suffix}` : unitLabel(unit)}
    onChange={(v) => {
      if (min != null && v === lower) onChange(min);
      else if (max != null && v === upper) onChange(max);
      else onChange(rulesMeasurement(v, unit, system));
    }}
  />;
}
