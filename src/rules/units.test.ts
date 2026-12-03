import { describe, expect, it } from 'vitest';
import { createDefaultState } from '../state/defaults';
import { getState, importState } from '../state/store';
import { displayMeasurement, formatMeasurement, formatMeasurementText, rulesMeasurement } from './units';

describe('measurement units', () => {
  it('uses metric for new campaigns and older saves while preserving an explicit preference', () => {
    const state = createDefaultState(() => 0);
    expect(state.settings.units).toBe('metric');
    const { units: _units, ...oldSettings } = state.settings;
    const old = { ...state, settings: oldSettings };
    expect(importState(old)).toBe(true);
    expect(getState().settings.units).toBe('metric');
    expect(getState().weather).toEqual(state.weather);
    expect(importState({ ...state, settings: { ...state.settings, units: 'imperial' } })).toBe(true);
    expect(getState().settings.units).toBe('imperial');
  });

  it('converts measurements and applies the correct inverse for inputs', () => {
    expect(formatMeasurement(32, '°F', 'metric')).toBe('0°C');
    expect(formatMeasurement(10, 'deltaF', 'metric')).toBe('5.6°C');
    expect(formatMeasurement(10, 'ft', 'metric')).toBe('3.05 m');
    expect(formatMeasurement(25, 'miles', 'metric')).toBe('40.23 km');
    expect(formatMeasurement(1, 'lb', 'metric')).toBe('0.45 kg');
    expect(formatMeasurement(1, 'gal', 'metric')).toBe('3.79 L');
    expect(formatMeasurement(1, 'pt', 'metric')).toBe('0.47 L');
    expect(rulesMeasurement(0, '°F', 'metric')).toBe(32);
    expect(displayMeasurement(rulesMeasurement(4.5, 'gal', 'metric'), 'gal', 'metric')).toBe(4.5);
    expect(rulesMeasurement(4.5, 'gal', 'imperial')).toBe(4.5);
  });

  it('presents the units in saved log text, including temperatures and deltas', () => {
    const log = 'High 68°F, low 32°F, colder by 10 °F. The party travels 24 miles.';
    expect(formatMeasurementText(log, 'metric')).toBe('High 20°C, low 0°C, colder by 5.6°C. The party travels 38.62 km.');
    expect(formatMeasurementText(log, 'imperial')).toBe(log);
    expect(formatMeasurementText('Base 68/32°F, altitude -10°F. Load 1,000 lb.', 'metric'))
      .toBe('Base 20/0°C, altitude -5.6°C. Load 453.59 kg.');
  });
});
