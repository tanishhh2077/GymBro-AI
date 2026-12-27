import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import type { AccountService } from '@/core/accountService';
import { createWorkoutStore } from '@/store/useWorkoutStore';
import { createWorkoutRepository } from '@/store/workoutRepository';
import type { Workout, WorkoutRoutine } from '@/types/workout';
import { labelInNameMismatches } from '@/testNames';
import { AccountPanel, RecordVersion } from './AccountPanel';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
async function text(value: Workout | WorkoutRoutine) {
  const container = document.createElement('div'); const root = createRoot(container);
  await act(async () => root.render(<RecordVersion value={value} />));
  const result = container.textContent; await act(async () => root.unmount()); return result;
}
it('shows workout notes and target weights so conflict versions that differ only there are distinguishable', async () => {
  const workout: Workout = { id: 'w', name: 'Push', unit: 'kg', startedAt: 1, finishedAt: 2, note: 'Device note',
    exercises: [{ id: 'e', name: 'Bench press', targetSets: 3, targetWeight: 60, sets: [{ id: 's', reps: 8, weight: 60 }] }] };
  expect(await text(workout)).toContain('Note: Device note');
  expect(await text(workout)).toContain('Planned: 3 sets · 60 kg');
  expect(await text({ ...workout, note: 'Cloud note' })).not.toEqual(await text(workout));
  const routine: WorkoutRoutine = { id: 'r', name: 'Heavy', unit: 'lb', exercises: [{ id: 'x', name: 'Row', targetReps: 8, targetWeight: 135 }] };
  expect(await text(routine)).toContain('— sets / 8 reps / 135 lb planned');
  expect(await text({ ...routine, exercises: [{ id: 'x', name: 'Row', targetReps: 8 }] })).toContain('— sets / 8 reps planned');
});

it('writes routine target weights in a conflict as the routine list writes them', async () => {
  const routine: WorkoutRoutine = { id: 'r', name: 'Light', unit: 'kg', exercises: [{ id: 'x', name: 'Row', targetReps: 8, targetWeight: 0.0000001 }] };
  expect(await text(routine)).toContain('8 reps / 0.0000001 kg planned');
  // An assisted target is negative added load, which reads as assistance rather than a hyphenated number.
  const assisted: WorkoutRoutine = { ...routine, exercises: [{ id: 'x', name: 'Pull-up', bodyweight: true, targetReps: 8, targetWeight: -20 }] };
  expect(await text(assisted)).toContain('8 reps / −20 kg assist planned');
});

it('labels sign-in form and moves focus to code input when email code is sent', async () => {
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  let resolveSend: () => void = () => {};
  const mockService: AccountService = {
    namespace: 'test',
    getAccount: async () => null,
    subscribe: () => () => {},
    sendCode: vi.fn(async () => new Promise<void>(res => { resolveSend = res; })),
    verifyCode: vi.fn(async () => ({ id: 'u1', email: 'user@example.test' })),
    signOut: vi.fn(async () => {}),
    cloud: vi.fn(),
  };
  const repository = createWorkoutRepository(new IDBFactory());
  const store = createWorkoutStore(repository);
  await store.getState().load();
  const guest = createWorkoutRepository(new IDBFactory(), 'guest');

  await act(async () => {
    root.render(<AccountPanel service={mockService} account={null} store={store} guest={guest} />);
  });

  const form = container.querySelector('form');
  expect(form?.getAttribute('aria-label')).toBe('Sign in');

  const emailInput = container.querySelector<HTMLInputElement>('input[type="email"]')!;
  expect(emailInput.id).toBeTruthy();
  const emailLabel = container.querySelector(`label[for="${emailInput.id}"]`);
  expect(emailLabel?.textContent).toContain('Email address');

  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(emailInput, 'user@example.test');
    emailInput.dispatchEvent(new Event('input', { bubbles: true }));
  });

  await act(async () => {
    form!.requestSubmit();
  });
  resolveSend();
  for (let i = 0; i < 5; i++) {
    await act(async () => {
      await new Promise(res => setTimeout(res, 0));
    });
  }

  const codeInput = container.querySelector<HTMLInputElement>('input[inputmode="numeric"]')!;
  expect(codeInput).toBeTruthy();
  expect(codeInput.id).toBeTruthy();
  const codeLabel = container.querySelector(`label[for="${codeInput.id}"]`);
  expect(codeLabel?.textContent).toContain('Email code');
  expect(document.activeElement).toBe(codeInput);
  // Voice control finds a field or button by the words a person sees.
  expect(labelInNameMismatches(container)).toEqual([]);

  await act(async () => root.unmount());
  container.remove();
});

it('keeps Preview sync and Sign out aligned when they wrap onto two lines', async () => {
  // At 320 px with Larger text the two buttons do not fit on one line. A left margin on Sign out indented it under
  // Preview sync once it wrapped; a wrapping row with a gap aligns them, as the Confirm sync row does.
  const container = document.createElement('div'); document.body.append(container); const root = createRoot(container);
  const store = createWorkoutStore(createWorkoutRepository(new IDBFactory())); await store.getState().load();
  const service: AccountService = { namespace: 'test', getAccount: async () => null, subscribe: () => () => {}, sendCode: vi.fn(),
    verifyCode: vi.fn(), signOut: vi.fn(), cloud: vi.fn() };
  await act(async () => root.render(<AccountPanel service={service} account={{ id: 'a', email: 'lifter@example.test' }} store={store}
    guest={createWorkoutRepository(new IDBFactory(), 'guest')} />));
  const button = (label: string) => [...container.querySelectorAll('button')].find(item => item.textContent === label)!;
  expect(button('Sign out').classList.contains('ml-2')).toBe(false);
  expect(button('Sign out').parentElement).toBe(button('Preview sync').parentElement);
  expect(button('Preview sync').parentElement!.className).toBe('flex flex-wrap gap-3');
  await act(async () => root.unmount()); container.remove();
});
