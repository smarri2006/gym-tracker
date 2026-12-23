import { useState } from 'preact/hooks';
import type { CounterItem, DietDay, Macros, Settings } from '../types';
import { useStore, dietDay, saveDietDay } from '../store';
import { countOf, dietPlan, dietTotals, isDone, mealLabel, overSittings, remaining, stepCount, streak, unitLabel, eaten, type DietTotals } from '../logic/diet';
import { tapWater } from '../logic/water';
import { addDays, fmtDate, parseISODate } from '../logic/dates';
import { fmtNum } from '../logic/validate';
import { NumField, haptic } from './common';
import { WaterCard } from './Water';
import { Icon } from './icons';

export function DietView(props: { goSettings: () => void }) {
  const st = useStore();
  const today = st.dietToday;
  const [past, setPast] = useState<string | null>(null); // null follows today, also past midnight
  const viewing = past ?? today;
  const go = (d: string) => setPast(d < today ? d : null);
  const day = dietDay(viewing);
  const { items, supplements, freeEntryMeals } = st.settings.diet;
  const { targets } = st.settings;
  const totals = dietTotals(day, items);
  const warnings = overSittings(day, items);
  const s = streak(st.diet, st.settings, today);
  const isToday = viewing === today;
  const required = items.filter(i => !i.optional);

  const update = (fn: (d: DietDay) => void) => { const d = structuredClone(dietDay(viewing)); fn(d); void saveDietDay(d); };

  if (!st.settings.configImported && items.length === 0) {
    return (
      <div class="view">
        <header><div class="over">Daily checklist</div><h1>Diet</h1></header>
        <div class="empty">
          Your checklist, targets and supplements come from your setup. Set it up in Settings with any AI.
          <button class="btn primary" onClick={props.goSettings}>Set up</button>
        </div>
      </div>
    );
  }

  const meals = [...new Set(items.map(i => i.meal))];
  const longDate = parseISODate(viewing).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });

  return (
    <div class="view">
      <header class="page-head">
        <div class="grow">
          <div class="over">{isToday ? longDate : 'History'}</div>
          <h1>{isToday ? 'Diet' : fmtDate(viewing)}</h1>
        </div>
        <div class="row">
          <button class="icon-btn filled" aria-label="Previous day" onClick={() => go(addDays(viewing, -1))}><Icon name="chevronLeft" size={20} /></button>
          <button class="icon-btn filled" style={{ marginLeft: '8px' }} aria-label="Next day" disabled={isToday} onClick={() => go(addDays(viewing, 1))}><Icon name="chevronRight" size={20} /></button>
        </div>
      </header>

      <TotalsPanel totals={totals} plan={dietPlan(day, items)} targets={targets} showFree={freeEntryMeals.length > 0} />
      <div class="row between small">
        <span class="over">{required.filter(i => isDone(day, i)).length} of {required.length} required</span>
        <span class="row gap" style={{ gap: '6px' }}><Icon name="sparkle" size={16} class="accent" /><span class="dim">{s > 0 ? `${s}-day streak on target` : "Hit both targets to start a streak"}</span></span>
      </div>

      {warnings.map((w, i) => (
        <div class="notice warn" key={i}>
          <Icon name="info" class="icon" />
          <span>{w.label}: {fmtNum(w.amount)} {w.unit} in one sitting. Your cap is {w.max}.</span>
        </div>
      ))}

      {meals.map(m => (
        <section class="section" key={m}>
          <span class="label">{mealLabel(m)}</span>
          <div class="list">
            {items.filter(i => i.meal === m).map(it => it.type === 'counter' ? (
              <CounterRow key={it.id} item={it} day={day} onStep={dir => update(d => { d.counts = { ...d.counts, [it.id]: stepCount(countOf(d, it), dir, it) }; })} />
            ) : (
              <div key={it.id}>
                <label class={`check-row ${day.checked[it.id] ? 'checked' : ''}`}>
                  <input type="checkbox" checked={!!day.checked[it.id]} onChange={e => update(d => { d.checked[it.id] = (e.target as HTMLInputElement).checked; })} />
                  <span class="item-main">
                    <span class="item-title">{it.label}</span>
                    <span class="muted small num">{fmtNum(it.kcal, 0)} kcal · {fmtNum(it.proteinG)} g protein</span>
                  </span>
                  <ItemTags item={it} />
                </label>
                {it.maxPerSitting && <SittingLogger day={day} itemId={it.id} unit={it.maxPerSitting.unit} max={it.maxPerSitting.amount} update={update} />}
              </div>
            ))}
          </div>
        </section>
      ))}

      {freeEntryMeals.length > 0 && (
        <section class="section">
          <span class="label">Free entry</span>
          <div class="stack">
            {freeEntryMeals.map(m => {
              const f = day.free[m] ?? { text: '', kcal: null, proteinG: null };
              const set = (patch: Partial<typeof f>) => update(d => { d.free[m] = { ...f, ...patch }; });
              return (
                <div class="panel stack" key={m} style={{ gap: '10px' }}>
                  <div class="serif" style={{ fontSize: '1.1rem' }}>{mealLabel(m)}</div>
                  <input class="text" placeholder="What did you eat?" value={f.text} onChange={e => set({ text: (e.target as HTMLInputElement).value })} />
                  <div class="grid2">
                    <label class="field">Calories<NumField kind="kcal" value={f.kcal} placeholder="kcal" onChange={n => set({ kcal: n })} /></label>
                    <label class="field">Protein<NumField kind="protein" value={f.proteinG} placeholder="g" onChange={n => set({ proteinG: n })} /></label>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {supplements.length > 0 && (
        <section class="section">
          <span class="label">Supplements</span>
          <div class="list">
            {supplements.map(sp => (
              <label class={`check-row ${day.supplements[sp.id] ? 'checked' : ''}`} key={sp.id}>
                <input type="checkbox" checked={!!day.supplements[sp.id]} onChange={e => update(d => { d.supplements[sp.id] = (e.target as HTMLInputElement).checked; })} />
                <span class="item-main"><span class="item-title">{sp.label}</span></span>
                {sp.optional && <span class="over small">optional</span>}
              </label>
            ))}
          </div>
        </section>
      )}

      {st.settings.showWater && <WaterCard date={viewing} ml={day.waterMl} onTap={dir => update(d => { d.waterMl = tapWater(d.waterMl, dir, st.settings.water); })} goSettings={props.goSettings} />}
    </div>
  );
}

const kcal = (n: number) => fmtNum(Math.round(n));
const grams = (n: number) => fmtNum(Math.round(n * 10) / 10);
/** What is left to a target, or how far over it is. */
const left = (n: number | null, show: (n: number) => string) => {
  if (n === null) return '–';
  return show(n) === '0' || n > 0 ? show(Math.abs(n)) : `${show(-n)} over`;
};

function TotalsPanel(props: { totals: DietTotals; plan: { required: Macros; withOptional: Macros }; targets: Settings['targets']; showFree: boolean }) {
  const { totals: t, plan, targets } = props;
  const rest = remaining(t.combined, targets);
  const hasOptional = plan.withOptional.kcal > plan.required.kcal || plan.withOptional.proteinG > plan.required.proteinG;
  // the target is only drawn when the plan goes past it; otherwise it is the end of the bar
  const targetInside = (targets.calories ?? Infinity) < plan.withOptional.kcal || (targets.proteinG ?? Infinity) < plan.withOptional.proteinG;
  const row = (label: string, m: Macros, cls = '') => <tr class={cls}><td>{label}</td><td>{kcal(m.kcal)}</td><td>{grams(m.proteinG)}</td></tr>;
  const ofTarget = (value: string, target: number | null) => <>{value}{target !== null && <span class="muted"> / {fmtNum(target)}</span>}</>;
  return (
    <div class="panel totals">
      <TotalBar label="Calories" unit="kcal" show={kcal} k="kcal" totals={t} plan={plan} target={targets.calories} />
      <TotalBar label="Protein" unit="g" show={grams} k="proteinG" totals={t} plan={plan} target={targets.proteinG} />
      <div class="legend muted tiny">
        <span><i class="sw required" />Required{(t.free.kcal > 0 || t.free.proteinG > 0) && ' + free entry'}</span>
        {hasOptional && <span><i class="sw optional" />Optional</span>}
        {targetInside && <span><i class="line" />Target</span>}
        <span><i class="mark" />All required done</span>
        {hasOptional && <span><i class="mark optional" />With suggested optional</span>}
      </div>
      <table class="table num">
        <thead><tr><th></th><th>kcal</th><th>Protein, g</th></tr></thead>
        <tbody>
          <tr><td>Required</td><td>{ofTarget(kcal(t.required.kcal), targets.calories)}</td><td>{ofTarget(grams(t.required.proteinG), targets.proteinG)}</td></tr>
          {row('Optional', t.optional)}
          {(props.showFree || t.free.kcal > 0 || t.free.proteinG > 0) && row('Free entry', t.free)}
          {row('Combined', t.combined, 'strong')}
          {(rest.kcal !== null || rest.proteinG !== null) && <tr class="strong"><td>Remaining to target</td><td>{left(rest.kcal, kcal)}</td><td>{left(rest.proteinG, grams)}</td></tr>}
        </tbody>
      </table>
    </div>
  );
}

/** Eaten so far against the target. Free entries fill the same part as required items; the marks show where the day would end up. */
function TotalBar(props: { label: string; unit: string; k: keyof Macros; show: (n: number) => string; totals: DietTotals; plan: { required: Macros; withOptional: Macros }; target: number | null }) {
  const { k, show, totals: t, plan, target } = props;
  const full = Math.max(target ?? 0, plan.withOptional[k], 1);
  const pct = (n: number) => `${Math.min(100, (n / full) * 100)}%`;
  const solid = t.required[k] + t.free[k];
  const hasOptional = plan.withOptional[k] > plan.required[k];
  return (
    <div class="total-bar">
      <div class="row between"><b class="small">{props.label}</b><span class="num"><span class="serif big">{show(t.combined[k])}</span><span class="muted small">{target !== null ? ` of ${fmtNum(target)}` : ''} {props.unit}</span></span></div>
      <div class="track" role="img" aria-label={`${props.label}: ${show(t.combined[k])}${target !== null ? ` of ${fmtNum(target)}` : ''} ${props.unit}. All required done: ${show(plan.required[k])}.${hasOptional ? ` With suggested optional: ${show(plan.withOptional[k])}.` : ''}`}>
        <span class="fill optional" style={{ width: pct(t.combined[k]) }} />
        <span class="fill" style={{ width: pct(solid) }} />
        {target !== null && target < full && <span class="target" style={{ left: pct(target) }} />}
        {plan.required[k] > 0 && <span class="mark" style={{ left: pct(plan.required[k]) }} />}
        {hasOptional && <span class="mark optional" style={{ left: pct(plan.withOptional[k]) }} />}
      </div>
    </div>
  );
}

function ItemTags(props: { item: { optional?: boolean; assumed?: boolean } }) {
  const { optional, assumed } = props.item;
  return <>{assumed && <span class="over small">assumed</span>}{optional && <span class="over small">optional</span>}</>;
}

function CounterRow(props: { item: CounterItem; day: DietDay; onStep: (dir: 1 | -1) => void }) {
  const { item, day } = props;
  const n = countOf(day, item), m = eaten(day, item);
  const tap = (dir: 1 | -1) => { haptic(); props.onStep(dir); };
  return (
    <div class="check-row counter" role="group" aria-label={item.label}>
      <span class="item-main">
        <span class="item-title">{item.label} <ItemTags item={{ assumed: item.assumed }} /></span>
        <span class="muted small num">{kcal(m.kcal)} kcal · {grams(m.proteinG)} g protein</span>
        {(item.optional || item.suggestedDaily !== null) && (
          <span class="muted tiny">{[item.optional && 'optional', item.suggestedDaily !== null && `suggested ${fmtNum(item.suggestedDaily)}`].filter(Boolean).join(' · ')}</span>
        )}
      </span>
      <button class="icon-btn filled" disabled={n <= 0} onClick={() => tap(-1)} aria-label={`Remove ${item.step} ${unitLabel(item.unit, item.step)}`}><span style={{ fontSize: '1.3rem' }}>−</span></button>
      <span class="count" role="status"><span class="serif num">{fmtNum(n)}</span><span class="muted tiny">{unitLabel(item.unit, n)}</span></span>
      <button class="icon-btn filled accent" onClick={() => tap(1)} aria-label={`Add ${item.step} ${unitLabel(item.unit, item.step)}`}><Icon name="plus" size={20} /></button>
    </div>
  );
}

function SittingLogger(props: { day: DietDay; itemId: string; unit: string; max: number; update: (fn: (d: DietDay) => void) => void }) {
  const [amt, setAmt] = useState<number | null>(null);
  const list = props.day.sittings[props.itemId] ?? [];
  return (
    <div class="sitting">
      <NumField kind="count" value={amt} onChange={setAmt} class="short" ariaLabel="Amount this sitting" placeholder={`≤ ${props.max}`} />
      <button class="btn sm" disabled={amt === null} onClick={() => {
        if (amt === null) return;
        props.update(d => { d.sittings[props.itemId] = [...(d.sittings[props.itemId] ?? []), amt]; d.checked[props.itemId] = true; });
        setAmt(null);
      }}>Log {props.unit}</button>
      {list.map((a, i) => (
        <button key={i} class={`tag ${a > props.max ? 'over' : ''}`} aria-label="Remove sitting" onClick={() => props.update(d => { d.sittings[props.itemId] = list.filter((_, k) => k !== i); })}>
          {fmtNum(a)} <Icon name="x" size={12} />
        </button>
      ))}
    </div>
  );
}
