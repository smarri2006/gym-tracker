/**
 * Keeps personal data out of this public repo. Plain JS because it uses Node's own modules.
 *
 * The real config is never in the repo, so CI can only check that no config but the example is
 * tracked. With a real one next to it (a gitignored my-config*.json, or PRIVATE_CONFIG=/path/to/it),
 * its values are searched for in every tracked and new file too. Failures name the file and the
 * field, never the value.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const EXAMPLE = 'my-config.example.json';
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).split('\0').filter(Boolean);
const files = git('ls-files', '-z', '--cached', '--others', '--exclude-standard')
  .filter(f => existsSync(f) && /\.(ts|tsx|mjs|js|json|md|css|html|yml|svg|txt)$/.test(f) && f !== 'package-lock.json')
  .map(name => ({ name, text: readFileSync(name, 'utf8') }));

/** Every value in the config distinctive enough to search for: longer texts, dates, and macros that belong together. */
function fingerprints(config) {
  const out = [];
  const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const near = (...pairs) => new RegExp(pairs.map(([k, v]) => `\\b${k}["']?\\s*:\\s*${esc(String(v))}(?![\\d.])`).join('[^{}]{0,40}?'));
  const walk = (v, at) => {
    if (typeof v === 'string') {
      if (/^\d{4}-\d{2}-\d{2}$/.test(v) || (v.length >= 12 && /\s/.test(v))) out.push({ at, test: t => t.includes(v) || t.includes(JSON.stringify(v).slice(1, -1)) });
      return;
    }
    if (!v || typeof v !== 'object') return;
    if (Array.isArray(v)) { v.forEach((x, i) => walk(x, `${at}[${i}]`)); return; }
    for (const keys of [['kcal', 'proteinG'], ['calories', 'proteinG'], ['rest', 'default', 'training']]) {
      if (keys.every(k => typeof v[k] === 'number' && v[k] > 0)) { const re = near(...keys.map(k => [k, v[k]])); out.push({ at: `${at} ${keys.join('+')}`, test: t => re.test(t) }); }
    }
    for (const [k, x] of Object.entries(v)) {
      // sums worked out from the items, not personal values themselves (the totals test uses some)
      if (k !== 'fixedTotals' && k !== 'planCheck') walk(x, at ? `${at}.${k}` : k);
    }
  };
  walk(config, '');
  return out;
}
const leaks = (config, where) => fingerprints(config).flatMap(p => where.filter(f => p.test(f.text)).map(f => `${f.name} contains ${p.at}`));

describe('privacy', () => {
  it('tracks no config except the made-up example', () => {
    expect(files.length).toBeGreaterThan(20);
    expect(files.filter(f => /my-config/.test(f.name)).map(f => f.name)).toEqual([EXAMPLE]);
    expect(files.filter(f => /\.json$/.test(f.name) && /"dietChecklist"/.test(f.text)).map(f => f.name)).toEqual([EXAMPLE]);
    const example = JSON.parse(files.find(f => f.name === EXAMPLE).text);
    expect(example._readme).toMatch(/^SAMPLE ONLY/);
    expect(example.targets).toMatchObject({ calories: 2000, proteinG: 100 });
    expect(example.bodyweight.entries).toEqual([]);
    for (const x of [...example.dietChecklist.items, ...example.dietChecklist.supplements]) expect(x.label).toMatch(/^Sample /);
  });
  it('ignores real configs, spreadsheets and backups', () => {
    const personal = ['my-config.json', 'my-config-v7.json', 'data/my-config.json', 'log.xlsx', 'log.csv', 'backups/a.json'];
    expect(execFileSync('git', ['check-ignore', '--no-index', ...personal], { encoding: 'utf8' }).trim().split('\n')).toEqual(personal);
  });
  it('finds a real value wherever it is', () => {
    const config = {
      targets: { calories: 3111, proteinG: 177 }, importRules: [{ until: '1999-02-03' }],
      dietChecklist: { items: [{ label: 'Purple noodles, 3 cups', kcal: 777, proteinG: 17.5 }, { label: 'Tea' }], fixedTotals: { kcal: 1, proteinG: 2 } }
    };
    const at = text => leaks(config, [{ name: 'f', text }]);
    expect(at("const t = { calories: 3111, proteinG: 177 };")).toEqual(['f contains targets calories+proteinG']);
    expect(at('{ "kcal": 777, "proteinG": 17.5 }')).toEqual(['f contains dietChecklist.items[0] kcal+proteinG']);
    expect(at('eats Purple noodles, 3 cups')).toEqual(['f contains dietChecklist.items[0].label']);
    expect(at('from 1999-02-03 on')).toEqual(['f contains importRules[0].until']);
    expect(at('{ kcal: 777, proteinG: 17.55 } { kcal: 1, proteinG: 2 } Tea')).toEqual([]);
  });

  const real = process.env.PRIVATE_CONFIG ? [process.env.PRIVATE_CONFIG] : readdirSync('.').filter(f => /my-config.*\.json$/.test(f) && f !== EXAMPLE);
  it.skipIf(!real.length)('has no value from the real config in any file', () => {
    for (const path of real) {
      const config = JSON.parse(readFileSync(path, 'utf8'));
      expect(fingerprints(config).length).toBeGreaterThan(0);
      expect(leaks(config, files)).toEqual([]);
    }
  });
});
