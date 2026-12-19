import { describe, expect, it } from 'vitest';
import { FIGURES } from '../src/ui/bodyShapes';
import { applyConfig, defaultSettings, parseGender } from '../src/logic/config';
import { seed } from './fixtures';

const regions = (shapes: { region?: string }[]) => [...new Set(shapes.map(s => s.region).filter(Boolean))].sort();
/** x of every coordinate pair in the paths of a region, optionally only within a height band. */
const xs = (shapes: { region?: string; d: string }[], region: string, y0 = -Infinity, y1 = Infinity) =>
  shapes.filter(s => s.region === region).flatMap(s => [...s.d.matchAll(/(-?\d*\.?\d+) (-?\d*\.?\d+)/g)])
    .filter(m => +m[2] >= y0 && +m[2] <= y1).map(m => +m[1]);

describe('muscle map figures', () => {
  it('the female figure has every tappable region the male one has', () => {
    for (const view of ['front', 'back'] as const) {
      expect(regions(FIGURES.female[view])).toEqual(regions(FIGURES.male[view]));
      expect(FIGURES.female[view].filter(s => s.region)).toHaveLength(FIGURES.male[view].filter(s => s.region).length);
    }
  });
  it('builds finite paths', () => {
    for (const fig of Object.values(FIGURES)) {
      for (const s of [...fig.front, ...fig.back]) expect(/NaN|Infinity/.test(s.d)).toBe(false);
      expect(/NaN|Infinity/.test(fig.silhouette)).toBe(false);
    }
  });
  it('gives the female figure a narrower waist, wider hips and hair', () => {
    // shapes are drawn on the left half, so a smaller x is farther from the midline
    const waist = (f: typeof FIGURES.male) => Math.min(...xs(f.front, 'obliques', 170, 185));
    const hips = (f: typeof FIGURES.male) => Math.min(...xs(f.back, 'glutes'));
    const shoulders = (f: typeof FIGURES.male) => Math.min(...xs(f.front, 'delt_side'));
    expect(waist(FIGURES.female)).toBeGreaterThan(waist(FIGURES.male));
    expect(hips(FIGURES.female)).toBeLessThan(hips(FIGURES.male));
    expect(shoulders(FIGURES.female)).toBeGreaterThan(shoulders(FIGURES.male));
    expect(FIGURES.female.front.some(s => s.kind === 'hair')).toBe(true);
    expect(FIGURES.male.front.some(s => s.kind === 'hair')).toBe(false);
  });
  it('leaves the male figure unchanged by the warp machinery', () => {
    // the first front shape is the ear, built from fixed points
    expect(FIGURES.male.front[0].d.startsWith('M83.6 29')).toBe(true);
  });
});

describe('gender in config', () => {
  const base = defaultSettings(seed.defaultTargets.ranges, seed.defaultTargets.optionalRegions);
  it('defaults to male, reads common spellings, and warns on anything else', () => {
    expect(base.gender).toBe('male');
    expect(applyConfig(base, { gender: 'Female' }).settings.gender).toBe('female');
    expect(parseGender(' woman ')).toBe('female');
    expect(parseGender('M')).toBe('male');
    const r = applyConfig({ ...base, gender: 'female' }, { gender: 'other' });
    expect(r.settings.gender).toBe('female');
    expect(r.warnings).toEqual(['Ignored "gender": use "male" or "female".']);
    expect(applyConfig({ ...base, gender: 'female' }, {}).settings.gender).toBe('female');
  });
});
