import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import type { FirstRunIntroState } from '@/components/useFirstRunIntro';
import { APP_NAME } from '@/core/names';
import { LiveStatus } from './LiveStatus';

const STEPS = [
  {
    title: 'Log workouts and routines',
    body: [
      'Record the weight and reps of each set while you train. Finished workouts appear in your history.',
      'Save a routine to start the same exercises again, with optional planned sets and reps kept apart from what you actually log.',
    ],
  },
  {
    title: 'Progress, records and optional backups',
    body: [
      'Progress shows charts and personal records calculated from the sets in your finished workouts.',
      'Workouts are saved on this device. Backup files and account sync are optional, and you can use the app as a guest.',
    ],
  },
  {
    title: 'Exercise video observations on this device',
    body: [
      'Choose one exercise from the 31-entry catalog for filming advice and its main joint angle. Every exercise is unvalidated.',
      'The video is processed on this device and is never uploaded. You see estimates of body positions and projected 2D joint angles, not a verdict on your form.',
    ],
  },
] as const;

export function FirstRunIntro({ onClose }: { onClose: () => void }) {
  const id = useId();
  const [step, setStep] = useState(0);
  const dialog = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  // Move focus to each step's heading so a screen reader announces the new content.
  useEffect(() => { heading.current?.focus(); }, [step]);
  const last = step === STEPS.length - 1;
  const current = STEPS[step];
  function keyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape') { event.preventDefault(); onClose(); return; }
    if (event.key !== 'Tab') return;
    // aria-modal alone does not stop Tab from reaching the page behind the intro.
    const buttons = [...dialog.current!.querySelectorAll('button')];
    const first = buttons[0];
    const end = buttons[buttons.length - 1];
    const start: (HTMLElement | null)[] = [first, heading.current, dialog.current];
    if (event.shiftKey && start.includes(document.activeElement as HTMLElement)) {
      event.preventDefault(); end.focus();
    } else if (!event.shiftKey && document.activeElement === end) {
      event.preventDefault(); first.focus();
    }
  }
  // The welcome is the dialog's title and each step a heading under it (DESIGN.md: no eyebrow labels).
  // A tap on the backdrop keeps focus where it was, and a tap on the intro's text focuses the dialog itself. Either
  // would otherwise leave focus on the page body, where Escape does nothing and Shift+Tab reaches the hidden page.
  return <div className="fixed inset-0 z-40 flex items-end justify-center bg-ink-950/80 p-4 sm:items-center"
    onMouseDown={event => { if (event.target === event.currentTarget) event.preventDefault(); }}>
    <div ref={dialog} role="dialog" aria-modal="true" aria-labelledby={`${id}-title`} aria-describedby={`${id}-body`}
      tabIndex={-1} onKeyDown={keyDown} className="card max-h-full w-full max-w-md space-y-4 overflow-y-auto p-5 outline-none">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h2 id={`${id}-title`} className="font-display text-2xl text-white">Welcome to {APP_NAME}</h2>
        <p className="text-xs text-slate-400">Step {step + 1} of {STEPS.length}</p>
      </div>
      <h3 ref={heading} tabIndex={-1} className="text-lg font-semibold text-white outline-none">{current.title}</h3>
      <div id={`${id}-body`} className="space-y-2 text-sm leading-relaxed text-slate-300">
        {current.body.map(text => <p key={text}>{text}</p>)}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
        <button type="button" className="btn-ghost" onClick={onClose}>Skip intro</button>
        <div className="flex gap-2">
          {step > 0 && <button type="button" className="btn-ghost" onClick={() => setStep(step - 1)}>Back</button>}
          {last
            ? <button type="button" className="btn-primary" onClick={onClose}>Get started</button>
            : <button type="button" className="btn-primary" onClick={() => setStep(step + 1)}>Next</button>}
        </div>
      </div>
    </div>
  </div>;
}

export function ShowIntroAgain({ intro }: { intro: FirstRunIntroState }) {
  return <div className="space-y-1">
    <button type="button" className="btn-ghost" onClick={intro.show}>Show intro again</button>
    <LiveStatus message={intro.notice} className="text-xs text-slate-500" />
  </div>;
}
