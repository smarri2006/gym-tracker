import { useState } from 'preact/hooks';
import type { CounterItem, DietDay, DietItem } from '../types';
import { useStore, dietDay, saveDietDay } from '../store';
import { addedMeals, countOf, dietTotals, eaten, isDone, mealLabel, newMealKey, overSittings, stepCount, streak, unitLabel } from '../logic/diet';
import { tapWater } from '../logic/water';
import { addDays, fmtDate, parseISODate } from '../logic/dates';
import { fmtNum } from '../logic/validate';
import { NumField, closeSheet, haptic, pushSheet } from './common';
import { WaterCard } from './Water';
import { Icon, Ring } from './icons';

export function DietView(props: { goSettings: () => void }) {
  const st = useStore();
  const today = st.dietToday;
  const [past, setPast] = useState<string | null>(null); // null follows today, also past midnight
  const viewing = past ?? today;
  const go = (d: string) => setPast(d < today ? d : null);
  const day = dietDay(viewing);
  const { items, supplements } = st.settings.diet;
  const { targets } = st.settings;
  const totals = dietTotals(day, items).combined;
  const warnings = overSittings(day, items);
  const s = streak(st.diet, st.settings, today);
  const isToday = viewing === today;
  const required = items.filter(i => !i.optional), optional = items.filter(i => i.optional);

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

  const meals = [...new Set(required.map(i => i.meal))];
  const added = addedMeals(day);
  const row = (it: DietItem) => it.type === 'counter' ? (
    <CounterRow key={it.id} item={it} day={day} onStep={dir => update(d => { d.counts = { ...d.counts, [it.id]: stepCount(countOf(d, it), dir, it) }; })} />
  ) : (
    <div key={it.id}>
      <label class={`check-row ${day.checked[it.id] ? 'checked' : ''}`}>
        <input type="checkbox" checked={!!day.checked[it.id]} onChange={e => update(d => { d.checked[it.id] = (e.target as HTMLInputElement).checked; })} />
        <span class="item-main">
          <span class="item-title">{it.label}</span>
          <span class="muted small num">{kcal(it.kcal)} kcal · {grams(it.proteinG)} g protein</span>
        </span>
        {it.assumed && <span class="over small">assumed</span>}
      </label>
      {it.maxPerSitting && <SittingLogger day={day} itemId={it.id} unit={it.maxPerSitting.unit} max={it.maxPerSitting.amount} update={update} />}
    </div>
  );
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

      <div class="rings">
        <TargetRing label="Calories" value={Math.round(totals.kcal)} target={targets.calories} unit="kcal" />
        <TargetRing label="Protein" value={Math.round(totals.proteinG * 10) / 10} target={targets.proteinG} unit="g" />
      </div>
      <div class="row between small">
        <span class="over">{required.filter(i => isDone(day, i)).length} of {required.length} required</span>
        <span class="row gap" style={{ gap: '6px' }}><Icon name="sparkle" size={16} class="accent" /><span class="dim">{s > 0 ? `${s}-day streak on target` : "Hit both targets to start a streak"}</span></span>
      </div>

      {st.settings.showWater && <WaterCard date={viewing} ml={day.waterMl} onTap={dir => update(d => { d.waterMl = tapWater(d.waterMl, dir, st.settings.water); })} goSettings={props.goSettings} />}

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
            {required.filter(i => i.meal === m).map(row)}
          </div>
        </section>
      ))}

      {optional.length > 0 && (
        <section class="section">
          <span class="label">Optional</span>
          <div class="list">{optional.map(row)}</div>
        </section>
      )}

      <section class="section">
        {added.length > 0 && (
          <>
            <span class="label">Added meals</span>
            <div class="list">
              {added.map(({ key, name, entry }) => (
                <button class="item" key={key} aria-label={`Edit ${name}`} onClick={() => openMeal(viewing, key)}>
                  <span class="item-main">
                    <span class="item-title">{name}</span>
                    <span class="muted small num">{kcal(entry.kcal ?? 0)} kcal · {grams(entry.proteinG ?? 0)} g protein</span>
                  </span>
                  <Icon name="chevronRight" size={18} class="chev" />
                </button>
              ))}
            </div>
          </>
        )}
        <button class="btn outline block" onClick={() => openMeal(viewing, null)}><Icon name="plus" size={18} />Add a meal</button>
      </section>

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
    </div>
  );
}

const kcal = (n: number) => fmtNum(Math.round(n));
const grams = (n: number) => fmtNum(Math.round(n * 10) / 10);

function TargetRing(props: { label: string; value: number; target: number | null; unit: string }) {
  const pct = props.target ? props.value / props.target : 0;
  const left = props.target != null ? Math.round((props.target - props.value) * 10) / 10 : null;
  return (
    <div class="ring-card">
      <div class="ring-wrap">
        <Ring value={pct} size={116} stroke={8} color={pct >= 0.95 ? 'var(--accent)' : 'var(--accent-hi)'} />
        <div class="ring-center">
          <span class="serif big num">{fmtNum(props.value)}</span>
          <span class="muted tiny">{props.target != null ? `of ${props.target} ${props.unit}` : props.unit}</span>
        </div>
      </div>
      <div class="small"><b>{props.label}</b></div>
      <div class="muted tiny">{left == null ? 'No target set' : left > 0 ? `${fmtNum(left)} ${props.unit} to go` : 'Target reached'}</div>
    </div>
  );
}

function CounterRow(props: { item: CounterItem; day: DietDay; onStep: (dir: 1 | -1) => void }) {
  const { item, day } = props;
  const n = countOf(day, item), m = eaten(day, item);
  const tap = (dir: 1 | -1) => { haptic(); props.onStep(dir); };
  return (
    <div class="check-row counter" role="group" aria-label={item.label}>
      <span class="item-main">
        <span class="item-title">{item.label}{item.assumed && <span class="over small"> assumed</span>}</span>
        <span class="muted small num">{kcal(m.kcal)} kcal · {grams(m.proteinG)} g protein</span>
        {item.suggestedDaily !== null && <span class="muted tiny">suggested {fmtNum(item.suggestedDaily)}</span>}
      </span>
      <button class="icon-btn filled" disabled={n <= 0} onClick={() => tap(-1)} aria-label={`Remove ${item.step} ${unitLabel(item.unit, item.step)}`}><span style={{ fontSize: '1.3rem' }}>−</span></button>
      <span class="count" role="status"><span class="serif num">{fmtNum(n)}</span><span class="muted tiny">{unitLabel(item.unit, n)}</span></span>
      <button class="icon-btn filled accent" onClick={() => tap(1)} aria-label={`Add ${item.step} ${unitLabel(item.unit, item.step)}`}><Icon name="plus" size={20} /></button>
    </div>
  );
}

/** Type in a meal that isn't on the checklist, or change one (key) already added that day. */
function openMeal(date: string, key: string | null) {
  const id = pushSheet(key ? 'Edit meal' : 'Add a meal', () => <MealForm date={date} mealKey={key} onDone={() => closeSheet(id)} />);
}

function MealForm(props: { date: string; mealKey: string | null; onDone: () => void }) {
  const [f, setF] = useState(() => (props.mealKey && dietDay(props.date).free[props.mealKey]) || { text: '', kcal: null, proteinG: null });
  const write = (fn: (d: DietDay) => void) => { const d = structuredClone(dietDay(props.date)); fn(d); void saveDietDay(d); props.onDone(); };
  const empty = f.kcal === null && f.proteinG === null;
  return (
    <form class="stack" onSubmit={e => { e.preventDefault(); if (!empty) write(d => { d.free[props.mealKey ?? newMealKey(d)] = { ...f, text: f.text.trim() }; }); }}>
      <label class="field">What did you eat?<input class="text" value={f.text} maxLength={80} autoComplete="off" placeholder="Optional" onInput={e => { const text = (e.target as HTMLInputElement).value; setF(x => ({ ...x, text })); }} /></label>
      <div class="grid2">
        <label class="field">Calories<NumField kind="kcal" value={f.kcal} placeholder="kcal" onChange={n => setF(x => ({ ...x, kcal: n }))} /></label>
        <label class="field">Protein<NumField kind="protein" value={f.proteinG} placeholder="g" onChange={n => setF(x => ({ ...x, proteinG: n }))} /></label>
      </div>
      <button class="btn primary block" type="submit" disabled={empty}>Save</button>
      {props.mealKey && <button class="btn danger block" type="button" onClick={() => write(d => { delete d.free[props.mealKey!]; })}>Delete meal</button>}
    </form>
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
