/**
 * Setup for new users without writing JSON by hand: a prompt they paste into any AI chat, which
 * interviews them and replies with a config the app imports. Pure: no DOM.
 * The example config below is placeholder data and is checked against applyConfig in the tests.
 */

export const EXAMPLE_CONFIG = {
  gender: 'female',
  targets: { calories: 2400, proteinG: 140, waterGoalMl: 3000 },
  safetyCues: { enabled: true, repCap: 12, flagRirZero: true, breathingReminder: true, suggestWeightBumpWhenAllSetsHitCap: true },
  gymProfiles: ['Home gym'],
  dietChecklist: {
    items: [
      { id: 'oats', meal: 'breakfast', label: 'Oats with milk', kcal: 350, proteinG: 15 },
      { id: 'nuts', meal: 'snack', label: 'Mixed nuts, small handful', kcal: 170, proteinG: 5, maxPerSitting: { amount: 30, unit: 'g' } }
    ],
    freeEntryMeals: ['lunch', 'dinner'],
    supplements: [{ id: 'creatine', label: 'Creatine 5 g' }, { id: 'vitamin_d', label: 'Vitamin D', optional: true }]
  },
  bodyweight: { unit: 'kg', weeklyGainThreshold: 0.5, entries: [{ date: '2026-01-15', weight: 75 }] }
};

export const MEALS = ['morning', 'breakfast', 'snack', 'lunch', 'dinner', 'lunch_dinner', 'night'];

export const SETUP_PROMPT = `I use a gym and diet tracker app that is set up from a JSON config. Help me write mine.

Interview me first. Ask a few short questions at a time and wait for my answers. Don't write the JSON until we've covered everything. If I skip a question, leave that part out.

Ask me about:
1. My gender, male or female. The app uses it to pick the body shown in its muscle map and exercise animations.
2. Units: kg or lb, for lifting and for bodyweight.
3. My current bodyweight (optional). If I give it, add it as one bodyweight entry dated today (ask me the date if you don't know it).
4. My goal (build muscle, lose fat or maintain), age, height and how active I am. Use these, with my gender, to suggest a daily calorie target and a daily protein target in grams. Show me the numbers and how you got them, and let me change them.
5. A daily water goal in ml (optional).
6. A weekly weight-gain alert: how much gain per week, in my unit, the app should point out (optional).
7. The gyms I train at. Each one becomes a gym profile, so history on different equipment isn't mixed. At least one.
8. Safety cues: whether I want the app to flag sets past a rep cap and sets with 0 reps in reserve, remind me to breathe, and suggest a weight increase when every set reaches the cap. Which rep cap to use (12 if I'm not sure).
9. What I eat on a normal day, meal by meal. For each regular food: a short label, its meal, and kcal and protein (g) per serving. Estimate the numbers for me and let me correct them. If I want a limit on how much of a food I have at once, add maxPerSitting.
10. Which meals I'd rather type in each day instead of ticking from a list.
11. Supplements I take, and which of them are optional.

Then reply with the whole config in one \`\`\`json code block. Follow this format exactly:
- Use only the keys in the example below. Leave out any section I didn't answer.
- Numbers are plain numbers: no units, no quotes. Dates are "YYYY-MM-DD".
- "gender" is "male" or "female".
- "meal" is one of: ${MEALS.join(', ')}.
- Each "id" is short, lowercase with underscores, and unique.
- No comments in the JSON.

Example of the format (placeholder values, not mine):
\`\`\`json
${JSON.stringify(EXAMPLE_CONFIG, null, 2)}
\`\`\`

After the code block, tell me: "Copy the JSON, then in the app open Settings and tap Paste config."`;

/**
 * Pull the config object out of pasted text: bare JSON, a fenced code block, or JSON with chat
 * text around it. Throws with a short reason when there is no JSON object to read.
 */
export function extractConfigJson(text: string, what = 'config'): unknown {
  // smart quotes sneak in when text passes through some chat apps and keyboards
  const t = text.trim().replace(/[\u201c\u201d]/g, '"');
  if (!t) throw new Error('Nothing pasted.');
  if (!t.includes('{')) throw new Error('No JSON found. Copy the whole code block the AI gave you.');
  // fenced blocks first (an opening fence ends its line), then the outermost braces of the whole text
  const candidates = [...t.matchAll(/```[\w-]*[ \t]*\n([\s\S]*?)```/g)].map(m => m[1]);
  candidates.push(t);
  for (const c of candidates) {
    const a = c.indexOf('{'), b = c.lastIndexOf('}');
    if (a < 0 || b <= a) continue;
    try {
      const v: unknown = JSON.parse(c.slice(a, b + 1));
      if (v && typeof v === 'object' && !Array.isArray(v)) return v;
    } catch { /* try the next candidate */ }
  }
  throw new Error(`The JSON is incomplete or broken. Ask the AI to send the full ${what} again in one code block.`);
}
