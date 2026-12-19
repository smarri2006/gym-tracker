import { useState } from 'preact/hooks';
import type { DietDay } from '../types';
import { useStore, dietDay, saveDietDay } from '../store';
import { dietTotals, overSittings, streak, mealLabel } from '../logic/diet';
import { addDays, fmtDate, parseISODate } from '../logic/dates';
import { fmtNum } from '../logic/validate';
import { NumField } from './common';
import { Icon, Ring } from './icons';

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
  const checkedCount = items.filter(i => day.checked[i.id]).length;

  const update = (fn: (d: DietDay) => void) => { const d = structuredClone(day); fn(d); void saveDietDay(d); };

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
          <button class="icon-btn filled" aria-label="Previous day" onClick={() => setDate(addDays(viewing, -1))}><Icon name="chevronLeft" size={20} /></button>
          <button class="icon-btn filled" style={{ marginLeft: '8px' }} aria-label="Next day" disabled={isToday} onClick={() => setDate(addDays(viewing, 1))}><Icon name="chevronRight" size={20} /></button>
        </div>
      </header>

      <div class="rings">
        <TargetRing label="Calories" value={totals.kcal} target={targets.calories} unit="kcal" />
        <TargetRing label="Protein" value={totals.proteinG} target={targets.proteinG} unit="g" />
      </div>
      <div class="row between small">
        <span class="over">{checkedCount} of {items.length} items</span>
        <span class="row gap" style={{ gap: '6px' }}><Icon name="sparkle" size={16} class="accent" /><span class="dim">{s > 0 ? `${s}-day streak on target` : "Hit both targets to start a streak"}</span></span>
      </div>

      {warnings.map((w, i) => (
        <div class="notice warn" key={i}>
          <Icon name="info" class="icon" />
          <span>{w.item.label}: {fmtNum(w.amount)} {w.item.maxPerSitting!.unit} in one sitting. Your cap is {w.item.maxPerSitting!.amount}.</span>
        </div>
      ))}

      {meals.map(m => (
        <section class="section" key={m}>
          <span class="label">{mealLabel(m)}</span>
          <div class="list">
            {items.filter(i => i.meal === m).map(it => (
              <div key={it.id}>
                <label class={`check-row ${day.checked[it.id] ? 'checked' : ''}`}>
                  <input type="checkbox" checked={!!day.checked[it.id]} onChange={e => update(d => { d.checked[it.id] = (e.target as HTMLInputElement).checked; })} />
                  <span class="item-main">
                    <span class="item-title">{it.label}</span>
                    <span class="muted small num">{it.kcal} kcal · {fmtNum(it.proteinG)} g protein</span>
                  </span>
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

      {(st.settings.showWater || targets.waterGoalMl) && (
        <section class="section">
          <span class="label">Water</span>
          <div class="panel row between">
            <button class="icon-btn filled" onClick={() => update(d => { d.waterMl = Math.max(0, d.waterMl - 250); })} aria-label="Remove 250 ml"><span style={{ fontSize: '1.3rem' }}>−</span></button>
            <div class="center">
              <div class="serif" style={{ fontSize: '1.8rem' }}><Icon name="water" size={20} class="accent" /> {day.waterMl} <span class="muted small">ml</span></div>
              {targets.waterGoalMl ? <div class="muted tiny">of {targets.waterGoalMl} ml · 250 ml per tap</div> : <div class="muted tiny">250 ml per tap</div>}
            </div>
            <button class="icon-btn filled accent" onClick={() => update(d => { d.waterMl += 250; })} aria-label="Add 250 ml"><Icon name="plus" size={20} /></button>
          </div>
        </section>
      )}
    </div>
  );
}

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
