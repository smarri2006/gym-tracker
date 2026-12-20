import { useMemo } from 'preact/hooks';
import { useStore, progressContext } from '../store';
import { progressPrompt } from '../logic/progressPrompt';
import { pushSheet, toast } from './common';
import { Icon } from './icons';

/** Copies a summary of the user's data with a prompt, for any AI chat. Nothing is sent from the app. */
export function AskAICard() {
  const st = useStore();
  return (
    <section class="setup-card alt">
      <div class="row gap" style={{ alignItems: 'flex-start' }}>
        <Icon name="sparkle" size={22} class="accent" />
        <div class="stack tight grow">
          <h3 style={{ margin: 0 }}>Ask AI about your progress</h3>
          <div class="dim small">Copies a summary of your workouts, muscle volume, bodyweight{st.settings.trackDiet ? ' and diet' : ''} with a prompt. Paste it into any AI chat for an overview, tips based on your numbers, and answers to your questions.</div>
        </div>
      </div>
      <div class="row gap wrap">
        <button class="btn primary sm" onClick={copyProgress}>Copy for AI</button>
        <button class="btn ghost sm" onClick={() => openProgressText(false)}>See what's shared</button>
      </div>
    </section>
  );
}

async function copyProgress() {
  const text = progressPrompt(progressContext());
  try {
    await navigator.clipboard.writeText(text);
    toast('Copied. Paste it into any AI chat.');
  } catch {
    openProgressText(true);
  }
}

function openProgressText(select: boolean) {
  pushSheet('Your progress for AI', () => <ProgressText select={select} />);
}

function ProgressText(props: { select: boolean }) {
  const text = useMemo(() => progressPrompt(progressContext()), []);
  return (
    <div class="stack" style={{ gap: '12px' }}>
      <span class="dim small">This is exactly what gets copied. It goes only to the AI you paste it into.</span>
      <textarea class="text prompt-text" readOnly rows={18} value={text} aria-label="Progress summary for AI"
        ref={el => { if (el && props.select) requestAnimationFrame(() => el.select()); }} />
      <button class="btn primary block" onClick={copyProgress}>Copy for AI</button>
    </div>
  );
}
