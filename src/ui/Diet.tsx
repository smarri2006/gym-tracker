import { useState } from 'preact/hooks';
import type { DietDay } from '../types';
import { useStore, dietDay, saveDietDay } from '../store';
import { dietTotals, overSittings, streak, mealLabel } from '../logic/diet';
import { addDays, fmtDate } from '../logic/dates';
import { fmtNum } from '../logic/validate';
import { NumField, Empty } from './common';

export function DietView(props: { goSettings: () => void }) {
  const st = useStore();
  const [date, setDate] = useState(st.today);
  const viewing = date > st.today ? st.today : date;
  const day = dietDay(viewing);
  const { items, supplements, freeEntryMeals } = st.settings.diet;
  const { targets } = st.settings;
  const totals = dietTotals(day, items);
  const warnings = overSittings(day, items);
  const s = streak(st.diet, st.settings, st.today);
  const isToday = viewing === st.today;

  const update = (fn: (d: DietDay) => void) => { const d = structuredClone(day); fn(d); void saveDietDay(d); };

  if (!st.settings.configImported && items.length === 0) {
    return (
      <div class="view">
        <h1>Diet</h1>
        <Empty>
          Your checklist comes from your private config file.
          <button class="btn primary" onClick={props.goSettings}>Import config in Settings</button>
        </Empty>
      </div>
    );
  }

  const meals = [...new Set(items.map(i => i.meal))];

  return (
    <div class="view">
      <header class="row between">
        <button class="icon-btn" aria-label="Previous day" onClick={() => setDate(addDays(viewing, -1))}>‹</button>
        <div class="center">
          <h1 class="no-margin">{isToday ? 'Today' : fmtDate(viewing)}</h1>
          <div class="muted small">Streak: {s} day{s === 1 ? '' : 's'} on target</div>
        </div>
        <button class="icon-btn" aria-label="Next day" disabled={isToday} onClick={() => setDate(addDays(viewing, 1))}>›</button>
      </header>

      <div class="totals card">
        <Meter label="Calories" value={totals.kcal} target={targets.calories} unit="kcal" />
        <Meter label="Protein" value={totals.proteinG} target={targets.proteinG} unit="g" />
      </div>

      {warnings.map((w, i) => (
        <div class="banner warn" key={i}>
          {w.item.label}: {fmtNum(w.amount)} {w.item.maxPerSitting!.unit} in one sitting (max {w.item.maxPerSitting!.amount}).
        </div>
      ))}

      {meals.map(m => (
        <div class="card" key={m}>
          <h3>{mealLabel(m)}</h3>
          {items.filter(i => i.meal === m).map(it => (
            <div key={it.id}>
              <label class="check-row">
                <input type="checkbox" checked={!!day.checked[it.id]} onChange={e => update(d => { d.checked[it.id] = (e.target as HTMLInputElement).checked; })} />
                <span class="grow">{it.label}</span>
                <span class="muted small nowrap">{it.kcal} kcal · {fmtNum(it.proteinG)} g</span>
              </label>
              {it.maxPerSitting && <SittingLogger day={day} itemId={it.id} unit={it.maxPerSitting.unit} max={it.maxPerSitting.amount} update={update} />}
            </div>
          ))}
        </div>
      ))}

      {freeEntryMeals.length > 0 && (
        <div class="card">
          <h3>Free entry</h3>
          {freeEntryMeals.map(m => {
            const f = day.free[m] ?? { text: '', kcal: null, proteinG: null };
            const set = (patch: Partial<typeof f>) => update(d => { d.free[m] = { ...f, ...patch }; });
            return (
              <div class="free-entry" key={m}>
                <div class="small"><b>{mealLabel(m)}</b></div>
                <input class="text" placeholder="What did you eat?" value={f.text} onChange={e => set({ text: (e.target as HTMLInputElement).value })} />
                <div class="grid2">
                  <label class="small">kcal<NumField kind="kcal" value={f.kcal} onChange={n => set({ kcal: n })} /></label>
                  <label class="small">protein g<NumField kind="protein" value={f.proteinG} onChange={n => set({ proteinG: n })} /></label>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {supplements.length > 0 && (
        <div class="card">
          <h3>Supplements</h3>
          {supplements.map(sp => (
            <label class="check-row" key={sp.id}>
              <input type="checkbox" checked={!!day.supplements[sp.id]} onChange={e => update(d => { d.supplements[sp.id] = (e.target as HTMLInputElement).checked; })} />
              <span class="grow">{sp.label}</span>
              {sp.optional && <span class="muted small">optional</span>}
            </label>
          ))}
        </div>
      )}

      {(st.settings.showWater || targets.waterGoalMl) && (
        <div class="card">
          <h3>Water</h3>
          <div class="row between">
            <button class="btn" onClick={() => update(d => { d.waterMl = Math.max(0, d.waterMl - 250); })} aria-label="Remove 250 ml">−250</button>
            <div class="center"><b>{day.waterMl} ml</b>{targets.waterGoalMl ? <div class="muted small">of {targets.waterGoalMl}</div> : null}</div>
            <button class="btn" onClick={() => update(d => { d.waterMl += 250; })} aria-label="Add 250 ml">+250</button>
          </div>
        </div>
      )}
    </div>
  );
}

function Meter(props: { label: string; value: number; target: number | null; unit: string }) {
  const pct = props.target ? Math.min(100, (props.value / props.target) * 100) : 0;
  const left = props.target != null ? Math.round((props.target - props.value) * 10) / 10 : null;
  return (
    <div class="meter">
      <div class="row between small">
        <b>{props.label}</b>
        <span>{fmtNum(props.value)}{props.target != null ? ` / ${props.target}` : ''} {props.unit}</span>
      </div>
      <div class="meter-track"><div class={`meter-fill ${pct >= 95 ? 'ok' : ''}`} style={{ width: `${pct}%` }} /></div>
      {left != null && <div class="muted small">{left > 0 ? `${left} ${props.unit} to go` : 'Target reached'}</div>}
    </div>
  );
}

function SittingLogger(props: { day: DietDay; itemId: string; unit: string; max: number; update: (fn: (d: DietDay) => void) => void }) {
  const [amt, setAmt] = useState<number | null>(null);
  const list = props.day.sittings[props.itemId] ?? [];
  return (
    <div class="sitting">
      <span class="muted small">Sitting ({props.unit}, max {props.max}):</span>
      <NumField kind="count" value={amt} onChange={setAmt} class="short" ariaLabel="Amount this sitting" placeholder={String(props.max)} />
      <button class="btn small-btn" disabled={amt === null} onClick={() => {
        if (amt === null) return;
        props.update(d => { d.sittings[props.itemId] = [...(d.sittings[props.itemId] ?? []), amt]; d.checked[props.itemId] = true; });
        setAmt(null);
      }}>Log</button>
      {list.map((a, i) => (
        <button key={i} class={`tag ${a > props.max ? 'over' : ''}`} aria-label="Remove sitting" onClick={() => props.update(d => { d.sittings[props.itemId] = list.filter((_, k) => k !== i); })}>{fmtNum(a)} ✕</button>
      ))}
    </div>
  );
}
