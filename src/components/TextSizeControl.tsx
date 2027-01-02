import { useId } from 'react';
import { LiveStatus } from './LiveStatus';
import { applyStoredTextSize, isTextSize, TEXT_SIZES, useTextSize } from './textSizePreference';

// Runs once when the app loads so a saved size is in place before the first paint.
applyStoredTextSize();

export function TextSizeControl() {
  const id = useId();
  const textSize = useTextSize();
  return <div role="group" aria-labelledby={`${id}-label`} className="settings-look">
    <div className="lift-row">
      <label id={`${id}-label`} htmlFor={id}>Text size</label>
      <select id={id} value={textSize.size} aria-describedby={`${id}-help`}
        onChange={event => { if (isTextSize(event.target.value)) textSize.setSize(event.target.value); }}>
        {TEXT_SIZES.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
      </select>
    </div>
    <p id={`${id}-help`} className="sr-only">Make all text larger on this device.</p>
    <LiveStatus message={textSize.notice} repeat={textSize.size} className="lift-problem" />
  </div>;
}
