import { APP_NAME } from '@/core/names';
import './pages.css';

/** The top line of a laptop window, on Home and the pages: every place the phone reaches through Home and the tab bar. */
export function DeskBar({ at, active, ready, onHome, onLift, onHistory, onProgress, onCheckForm }: { /** The screen that is open. */ at: string; active: boolean; ready: boolean; onHome: () => void; onLift: () => void; onHistory: () => void; onProgress: () => void; onCheckForm: () => void }) {
  const here = (view: string) => at === view ? 'page' as const : undefined;
  return <><span className="desk-brand">{APP_NAME}</span><nav aria-label="Main navigation" className="desk-nav">
    <button type="button" aria-current={here('home')} onClick={onHome}>Home</button>
    <button type="button" disabled={!ready} onClick={onLift}>{active ? 'Resume workout' : 'Lift'}</button>
    <button type="button" aria-current={here('analysis')} onClick={onCheckForm}>Check form</button>
    <button type="button" aria-current={here('history')} onClick={onHistory}>History</button>
    <button type="button" aria-current={here('progress')} onClick={onProgress}>Progress</button></nav></>;
}
