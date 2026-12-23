/**
 * Setup for new users without writing JSON by hand: a prompt they paste into any AI chat, which
 * interviews them and replies with a config the app imports. Pure: no DOM.
 * The example config below is placeholder data and is checked against applyConfig in the tests.
 */

export const EXAMPLE_CONFIG = {
  gender: 'female',
  trackDiet: true,
  targets: { calories: 2400, proteinG: 140, waterGoalMl: 3000 },
  waterTracker: { glassMl: 250, barMax: 14, goalGlasses: { rest: 11, default: 12, training: 13 } },
  safetyCues: { enabled: true, repCap: 12, flagRirZero: true, breathingReminder: true, suggestWeightBumpWhenAllSetsHitCap: true },
  gymProfiles: ['Home gym'],
  dietChecklist: {
    items: [
      { id: 'oats', type: 'check', meal: 'breakfast', label: 'Oats with milk', kcal: 350, proteinG: 15 },
      { id: 'nuts', type: 'check', meal: 'snack', label: 'Mixed nuts, small handful', kcal: 170, proteinG: 5, maxPerSitting: { amount: 30, unit: 'g' } },
      { id: 'strawberries', type: 'counter', meal: 'snack', label: 'Strawberries', unit: 'strawberry', step: 1, perUnit: { kcal: 4, proteinG: 0.1 }, suggestedDaily: 8, optional: true },
      { id: 'canteen_lunch', type: 'check', meal: 'lunch', label: 'Canteen lunch, rough guess', kcal: 600, proteinG: 25, assumed: true }
    ],
    freeEntryMeals: ['lunch', 'dinner'],
    supplements: [{ id: 'creatine', label: 'Creatine 5 g' }, { id: 'vitamin_d', label: 'Vitamin D', optional: true }]
  },
  bodyweight: { unit: 'kg', weeklyGainThreshold: 0.5, entries: [{ date: '2026-01-15', weight: 75 }] }
};

export const MEALS = ['morning', 'breakfast', 'snack', 'lunch', 'dinner', 'lunch_dinner', 'night'];

export const SETUP_PROMPT = `I use a workout tracker app, with optional diet tracking, that is set up from a JSON config. Help me write mine.

How to interview me:
- Ask a few short questions at a time and wait for my answers. Don't write the JSON until we've covered everything.
- I can answer any question, say "I don't know" or "suggest one", or skip it.
- If I don't know or ask you to suggest: ask only for what you need to make a good suggestion, and never again for anything I've already told you. Then suggest a value, say in one line how you got it, and let me accept or change it.
- If I skip a question, leave that part out. The app works without it, and I can change everything later in its Settings.

Start by asking whether I want to track workouts only, or workouts and diet. If workouts only, skip the questions marked (diet) and set "trackDiet" to false.

Ask me about:
1. My gender, male or female. The app uses it to pick the body shown in its muscle map and exercise animations.
2. Units: kg or lb, for lifting and for bodyweight.
3. My current bodyweight. If I give it, add it as one bodyweight entry dated today (ask me the date if you don't know it). It also helps you suggest targets below.
4. The gyms I train at. Each one becomes a gym profile, so history on different equipment isn't mixed.
5. Safety cues: whether I want the app to flag sets past a rep cap and sets with 0 reps in reserve, remind me to breathe, and suggest a weight increase when every set reaches the cap. Rep cap: suggest 12 if I'm not sure.
6. A weekly weight-gain alert: the app points it out when I gain faster than this per week, in my unit. To suggest one, ask my goal; for building muscle, about 0.5% of bodyweight per week.
7. (diet) A daily calorie target and a daily protein target in grams. If I don't have them, ask my goal (build muscle, lose fat or maintain), age, height, bodyweight and how active I am. Estimate calories with the Mifflin-St Jeor equation times an activity factor, then add about 250 kcal to build muscle or take off about 400 to lose fat. Suggest protein at about 1.6-2.2 g per kg of bodyweight. Round the numbers and show me the working.
8. (diet) Water: a daily goal in ml, the size of the glass or bottle I usually drink from (300 ml if I'm not sure), and whether I want a higher goal on training days and a lower one on rest days. To suggest a daily goal, about 30-35 ml per kg of bodyweight. The app counts glasses, so give the "waterTracker" goals in glasses, with barMax a little above the highest one.
9. (diet) What I eat on a normal day, meal by meal. For each regular food: a short label, its meal, and kcal and protein (g) per serving. Estimate the numbers for me and let me correct them. Each food is one of two types:
   - "check": eaten or not, with fixed kcal and protein.
   - "counter": something I count by the piece and have a varying amount of. Give perUnit (kcal and protein of one piece), the unit in singular, and suggestedDaily if I aim for a number. There is no upper limit.
   Also ask which foods are extras: "optional": true keeps them out of the required total. For a meal I can't track exactly, add a cautious estimate with "assumed": true. If I want a limit on how much of a "check" food I have at once, add maxPerSitting.
10. (diet) Which meals I'd rather type in each day instead of ticking from a list.
11. (diet) Supplements I take, and which of them are optional.

Then reply with the whole config in one \`\`\`json code block. Follow this format exactly:
- Use only the keys in the example below. Leave out any section I skipped; for workouts only, leave out "targets", "waterTracker" and "dietChecklist".
- Numbers are plain numbers: no units, no quotes. Dates are "YYYY-MM-DD".
- "gender" is "male" or "female". "trackDiet" is true or false.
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
