import { useId } from 'react';
import { isAppearancePreference, type AppearanceSettings } from '@/store/useAppearance';
import { LiveStatus } from './LiveStatus';
import { applyStoredTextSize, isTextSize, TEXT_SIZES, useTextSize } from './textSizePreference';

// Runs once when the app loads so a saved size is in place before the first paint.
applyStoredTextSize();

export function AppearanceControl({ settings }: { settings: AppearanceSettings }) {
  const id = useId();
  const textSize = useTextSize();
  // Each setting is its own named group: one region around both made a screen reader
  // announce Text size as part of Appearance.
  return <div>
    <div role="group" aria-labelledby={`${id}-label`} className="settings-look">
      <div className="lift-row">
        <label id={`${id}-label`} htmlFor={id}>Appearance</label>
        <select id={id} value={settings.preference} aria-describedby={`${id}-help`}
          onChange={event => { if (isAppearancePreference(event.target.value)) settings.setPreference(event.target.value); }}>
          <option value="system">System</option><option value="light">Light</option><option value="dark">Dark</option>
        </select>
      </div>
      <p id={`${id}-help`} className="sr-only">Follow your device or choose a theme.</p>
      <p role="status" className="sr-only">Using the {settings.resolved} appearance.</p>
      {/* Each change chooses a new value, so a notice standing from an earlier change is said again for this one. */}
      <LiveStatus message={settings.notice} repeat={settings.preference} className="lift-problem" />
    </div>
    <div role="group" aria-labelledby={`${id}-size-label`} className="settings-look">
      <div className="lift-row">
        <label id={`${id}-size-label`} htmlFor={`${id}-size`}>Text size</label>
        <select id={`${id}-size`} value={textSize.size} aria-describedby={`${id}-size-help`}
          onChange={event => { if (isTextSize(event.target.value)) textSize.setSize(event.target.value); }}>
          {TEXT_SIZES.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
        </select>
      </div>
      <p id={`${id}-size-help`} className="sr-only">Make all text larger on this device.</p>
      <LiveStatus message={textSize.notice} repeat={textSize.size} className="lift-problem" />
    </div>
  </div>;
}
