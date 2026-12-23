import type { ComponentChildren, VNode } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { parseField, fmtNum, type FieldKind } from '../logic/validate';
import { Icon } from './icons';

// ---------- sheet (modal) stack ----------
interface SheetDef { id: number; title: string; render: () => VNode | null }
let sheets: SheetDef[] = [];
let nextId = 1;
const sheetListeners = new Set<() => void>();
const emit = () => sheetListeners.forEach(l => l());
export function pushSheet(title: string, render: () => VNode | null): number {
  const id = nextId++; sheets = [...sheets, { id, title, render }]; emit(); return id;
}
export function popSheet() { sheets = sheets.slice(0, -1); emit(); }
export function closeSheet(id: number) { sheets = sheets.filter(s => s.id !== id); emit(); }
export function closeAllSheets() { sheets = []; emit(); }

export function SheetHost() {
  const [, set] = useState(0);
  useEffect(() => { const l = () => set(x => x + 1); sheetListeners.add(l); return () => { sheetListeners.delete(l); }; }, []);
  return (
    <>
      {sheets.map((s, i) => (
        <div class="sheet-backdrop" key={s.id} style={{ zIndex: 50 + i }} onClick={e => { if (e.target === e.currentTarget) closeSheet(s.id); }}>
          <div class="sheet" role="dialog" aria-label={s.title}>
            <div class="sheet-grab" />
            <div class="sheet-head">
              <h2>{s.title}</h2>
              <button class="icon-btn filled" aria-label="Close" onClick={() => closeSheet(s.id)}><Icon name="x" size={18} /></button>
            </div>
            <div class="sheet-body">{s.render()}</div>
          </div>
        </div>
      ))}
    </>
  );
}

// ---------- toast ----------
let toastMsg: string | null = null;
let toastTimer: number | undefined;
const toastListeners = new Set<() => void>();
export function toast(msg: string) {
  toastMsg = msg; toastListeners.forEach(l => l());
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => { toastMsg = null; toastListeners.forEach(l => l()); }, 2600);
}
export function ToastHost() {
  const [, set] = useState(0);
  useEffect(() => { const l = () => set(x => x + 1); toastListeners.add(l); return () => { toastListeners.delete(l); }; }, []);
  return toastMsg ? <div class="toast" role="status">{toastMsg}</div> : null;
}

// ---------- strict number input ----------
/**
 * Text input that only ever reports a valid number or null upward.
 * Invalid text stays local and is shown in red; it is never saved.
 */
/** A light tap on phones that support it (iPhone web apps don't). */
export const haptic = () => { navigator.vibrate?.(10); };

export function NumField(props: {
  value: number | null; kind: FieldKind; onChange: (n: number | null) => void;
  placeholder?: string; label?: string; class?: string; flag?: boolean; ariaLabel?: string;
}) {
  const [text, setText] = useState(fmtNum(props.value, 2));
  const [focused, setFocused] = useState(false);
  useEffect(() => { if (!focused) setText(fmtNum(props.value, 2)); }, [props.value, focused]);
  const parsed = parseField(text, props.kind);
  const invalid = Number.isNaN(parsed);
  const intOnly = props.kind === 'reps' || props.kind === 'rir' || props.kind === 'hr';
  return (
    <input
      class={`num ${invalid ? 'invalid' : ''} ${props.flag ? 'flagged' : ''} ${props.class ?? ''}`}
      inputMode={intOnly ? 'numeric' : 'decimal'}
      pattern={intOnly ? '[0-9]*' : undefined}
      autoComplete="off"
      aria-label={props.ariaLabel ?? props.label}
      aria-invalid={invalid}
      placeholder={props.placeholder}
      value={text}
      onFocus={() => setFocused(true)}
      onBlur={() => { setFocused(false); if (invalid) setText(fmtNum(props.value, 2)); }}
      onInput={e => {
        const t = (e.target as HTMLInputElement).value;
        setText(t);
        const n = parseField(t, props.kind);
        if (!Number.isNaN(n)) props.onChange(n);
      }}
    />
  );
}

export function Toggle(props: { checked: boolean; onChange: (v: boolean) => void; label: ComponentChildren; sub?: string }) {
  return (
    <label class="setting">
      <span class="setting-text"><span>{props.label}</span>{props.sub && <span class="muted small">{props.sub}</span>}</span>
      <input class="switch" type="checkbox" role="switch" checked={props.checked} onChange={e => props.onChange((e.target as HTMLInputElement).checked)} />
    </label>
  );
}

/** A settings row: label on the left, control on the right. */
export function Setting(props: { label: ComponentChildren; sub?: string; children: ComponentChildren }) {
  return (
    <label class="setting">
      <span class="setting-text"><span>{props.label}</span>{props.sub && <span class="muted small">{props.sub}</span>}</span>
      {props.children}
    </label>
  );
}

export function Empty(props: { children: ComponentChildren }) { return <div class="empty">{props.children}</div>; }

// ---------- files ----------
export function pickFile(accept: string): Promise<File | null> {
  return new Promise(resolve => {
    const input = document.createElement('input');
    input.type = 'file'; input.accept = accept;
    input.onchange = () => resolve(input.files?.[0] ?? null);
    input.click();
  });
}

export async function saveBlob(blob: Blob, filename: string) {
  const file = new File([blob], filename, { type: blob.type });
  const nav = navigator as Navigator & { canShare?: (d: unknown) => boolean };
  if (nav.canShare?.({ files: [file] }) && /iPhone|iPad|iPod/.test(navigator.userAgent)) {
    try { await navigator.share({ files: [file], title: filename }); return; } catch { /* fall back */ }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

export function confirmDialog(msg: string): boolean { return window.confirm(msg); }
