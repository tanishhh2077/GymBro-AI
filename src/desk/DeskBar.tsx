import { APP_NAME } from '@/core/names';

/** The laptop screen's top line: every place the phone reaches through Home and the tab bar. */
export function DeskBar({ active, ready, onLift, onHistory, onProgress, onCheckForm }: { active: boolean; ready: boolean; onLift: () => void; onHistory: () => void; onProgress: () => void; onCheckForm: () => void }) {
  return <><span className="desk-brand">{APP_NAME}</span><nav aria-label="Main navigation" className="desk-nav">
    <button type="button" disabled={!ready} onClick={onLift}>{active ? 'Resume workout' : 'Lift'}</button>
    <button type="button" onClick={onCheckForm}>Check form</button>
    <button type="button" onClick={onHistory}>History</button>
    <button type="button" onClick={onProgress}>Progress</button></nav></>;
}
