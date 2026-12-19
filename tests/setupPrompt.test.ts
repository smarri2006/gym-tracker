import { describe, expect, it } from 'vitest';
import { applyConfig, defaultSettings } from '../src/logic/config';
import { EXAMPLE_CONFIG, MEALS, SETUP_PROMPT, extractConfigJson } from '../src/logic/setupPrompt';
import { MEAL_LABELS } from '../src/logic/diet';
import sample from '../data/sample-config.json';
import { seed } from './fixtures';

const base = defaultSettings(seed.defaultTargets.ranges, seed.defaultTargets.optionalRegions);

describe('setup prompt', () => {
  it('its example config imports cleanly, so the AI copies a format the app reads', () => {
    const r = applyConfig(base, EXAMPLE_CONFIG);
    expect(r.warnings).toEqual([]);
    expect(r.settings.targets.calories).toBe(2400);
    expect(r.settings.diet.items).toHaveLength(2);
    expect(r.settings.diet.items[1].maxPerSitting).toEqual({ amount: 30, unit: 'g' });
    expect(r.settings.diet.supplements[1].optional).toBe(true);
    expect(r.bodyweight).toEqual([{ date: '2026-01-15', weight: 75 }]);
  });
  it('the example in the prompt text is the one tested here', () => {
    expect(extractConfigJson(SETUP_PROMPT)).toEqual(EXAMPLE_CONFIG);
  });
  it('only lists meals the diet view knows how to name', () => {
    for (const m of MEALS) expect(MEAL_LABELS[m]).toBeTruthy();
  });
  it('the sample config still imports without unknown-field warnings', () => {
    expect(applyConfig(base, sample).warnings).toEqual([]);
  });
  it('lets people say they do not know, ask for a suggestion, skip, or track workouts only', () => {
    expect(SETUP_PROMPT).toContain('"I don\'t know" or "suggest one", or skip it');
    expect(SETUP_PROMPT).toContain('ask only for what you need to make a good suggestion');
    expect(SETUP_PROMPT).toMatch(/workouts only, skip the questions marked \(diet\) and set "trackDiet" to false/);
    expect(SETUP_PROMPT.match(/^\d+\. \(diet\)/gm)).toHaveLength(5);
  });
  it('reads trackDiet, and keeps diet tracking on by default', () => {
    expect(base.trackDiet).toBe(true);
    const off = applyConfig(base, { trackDiet: false, gymProfiles: ['Home'] });
    expect(off.warnings).toEqual([]);
    expect(off.settings.trackDiet).toBe(false);
    expect(off.settings.targets).toEqual(base.targets);
    expect(applyConfig(off.settings, {}).settings.trackDiet).toBe(false);
    expect(applyConfig(base, { trackDiet: 'no' }).warnings).toEqual(['Ignored "trackDiet": use true or false.']);
  });
  it('flags unknown fields', () => {
    expect(applyConfig(base, { targetz: {} }).warnings).toEqual(['Ignored unknown field "targetz".']);
  });
});

describe('extractConfigJson', () => {
  const cfg = { targets: { calories: 2000 } };
  it('reads bare JSON', () => {
    expect(extractConfigJson(JSON.stringify(cfg))).toEqual(cfg);
  });
  it('reads a fenced block inside a chat reply', () => {
    const reply = 'Here you go!\n\n```json\n' + JSON.stringify(cfg, null, 2) + '\n```\n\nCopy the JSON, then paste it.';
    expect(extractConfigJson(reply)).toEqual(cfg);
  });
  it('reads JSON with text around it and no fence', () => {
    expect(extractConfigJson('Config: {"targets": {"calories": 2000}} Done.')).toEqual(cfg);
  });
  it('picks the block that parses when the reply has braces elsewhere', () => {
    const reply = 'Fill in {your name} later.\n```json\n' + JSON.stringify(cfg) + '\n```';
    expect(extractConfigJson(reply)).toEqual(cfg);
  });
  it('fixes smart quotes', () => {
    expect(extractConfigJson('{\u201ctargets\u201d: {\u201ccalories\u201d: 2000}}')).toEqual(cfg);
  });
  it('explains what went wrong', () => {
    expect(() => extractConfigJson('   ')).toThrow(/Nothing pasted/);
    expect(() => extractConfigJson('sure, what are your goals?')).toThrow(/No JSON found/);
    expect(() => extractConfigJson('```json\n{"targets": {"calories": 20\n```')).toThrow(/incomplete or broken/);
    expect(() => extractConfigJson('Here is the config:\n```json\n{"targets": {"calo')).toThrow(/incomplete or broken/);
    expect(() => extractConfigJson('{"targets": {"calories": }')).toThrow(/incomplete or broken/);
  });
});
