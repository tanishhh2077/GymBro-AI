import { useId, useLayoutEffect, useRef, useState } from 'react';
import { readProfiles, saveProfiles, type EquipmentProfile } from '@/core/localUtilities';
import type { WeightUnit } from '@/types/workout';
import { calculatePlates, type PlateInventory, type PlateResult } from '@/core/plateCalculator';
import { LiveStatus } from './LiveStatus';
import { useRepeatGap } from './useRepeatGap';

const inputClass = 'mt-1 w-full rounded-lg border border-white/15 bg-ink-900 px-3 py-2 text-base text-white';

export function PlateCalculator({ unit }: { unit: WeightUnit }) {
  const id = useId();
  const [profiles, setProfiles] = useState(readProfiles);
  const [profileName, setProfileName] = useState('');
  const [profileError, setProfileError] = useState('');
  function persistProfiles(next: EquipmentProfile[]) {
    try { setProfiles(saveProfiles(next, Boolean(profiles.notice))); setProfileError(''); return true; }
    catch (error) { setProfileError(error instanceof Error ? error.message : 'Equipment could not be saved.'); return false; }
  }
  const [target, setTarget] = useState('');
  const [bar, setBar] = useState(unit === 'lb' ? '45' : '20');
  const [inventory, setInventory] = useState<PlateInventory[]>(() =>
    (unit === 'lb' ? ['45', '35', '25', '10', '5', '2.5'] : ['25', '20', '15', '10', '5', '2.5'])
      .map(weight => ({ weight, pairs: '1' })));
  const [result, setResult] = useState<PlateResult | null>(null);
  const shown = profiles.value.filter(p => p.unit === unit);
  // Every Workout screen carries this calculator, usually closed. Its body (profiles, inventory
  // rows and form) is built only while open; the entries above live here, so they survive closing.
  const [open, setOpen] = useState(false);
  // Each Calculate press makes a new result, so the same answer empties its region briefly and is said again.
  const exact = result?.status === 'exact' ? result : null;
  const exactBlank = useRepeatGap(exact ? JSON.stringify(exact) : '', result);
  // Remove and Delete take the pressed button away, and the twelfth row disables Add denomination; each drops focus
  // to the page. Focus the plate weight now in that place (or the one before it), the new twelfth row, or Add
  // denomination once no row is left; after Delete, the next profile's Load, the one before it, or Save.
  const focusAfter = useRef<{ plate: number } | { profile?: number } | null>(null);
  const addButton = useRef<HTMLButtonElement>(null);
  const saveButton = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    const next = focusAfter.current;
    if (!next) return;
    focusAfter.current = null;
    if ('plate' in next) (next.plate < 0 ? addButton.current : document.getElementById(`${id}-plate-${next.plate}`))?.focus();
    else (next.profile === undefined ? saveButton.current : document.getElementById(`${id}-load-${next.profile}`))?.focus();
  }, [inventory, profiles, id]);
  function changeInventory(index: number, field: keyof PlateInventory, value: string) {
    setInventory(previous => previous.map((entry, i) => i === index ? { ...entry, [field]: value } : entry));
    setResult(null);
  }
  // As in ExercisePicker: the summary click sets the state at once; onToggle catches
  // openings the browser makes by itself.
  return <details open={open} onToggle={event => setOpen(event.currentTarget.open)} className="rounded-xl border border-white/10 bg-ink-900/50 p-4">
    <summary className="cursor-pointer text-lg font-semibold text-white"
      onClick={event => { event.preventDefault(); setOpen(current => !current); }}>Plate calculator</summary>
    {open && <>
    <p className="mt-3 text-sm text-slate-400">Optional balanced barbell loading in {unit}. Review the suggested inventory for your equipment. One pair means one plate on each side.</p>
    <p className="mt-2 text-xs text-slate-500">This calculator does not log or change sets. Unsaved inputs stay here until you leave this screen or reload. Log actual weight with the existing set controls.</p>
    <section aria-label="Equipment profiles" className="mt-4 space-y-3">
      <p className="text-sm text-slate-400">Save up to 20 named equipment profiles on this device. Only bar, plates and unit are saved, not target weight or sets. Profiles are not included in backups or sync. Loading replaces calculator equipment inputs only.</p>
      <label htmlFor={`${id}-profile`} className="block text-sm text-slate-300">Equipment profile name</label>
      <input id={`${id}-profile`} maxLength={60} className={inputClass} value={profileName} onChange={event => setProfileName(event.target.value)} />
      <button type="button" ref={saveButton} className="btn-ghost" onClick={() => {
        const latest = readProfiles();
        const existing = latest.notice || profiles.notice ? profiles.value : latest.value;
        if (existing.some(p => p.name === profileName.trim() && p.unit === unit)) {
          setProfileError('That name already exists for this unit. Use a new name or delete the old profile first.'); return;
        }
        persistProfiles([...existing, { name: profileName.trim(), unit, bar, inventory: inventory.map(p => ({ ...p })) }]);
      }}>Save equipment profile</button>
      {shown.map((profile, at) => <div key={profile.name} className="flex flex-wrap gap-2">
        <button type="button" id={`${id}-load-${at}`} className="btn-ghost break-all" onClick={() => {
          setBar(profile.bar); setInventory(profile.inventory.map(p => ({ ...p }))); setResult(null);
        }}>Load {profile.name}</button>
        <button type="button" className="btn-ghost break-all" onClick={() => {
          const latest = readProfiles();
          const existing = latest.notice || profiles.notice ? profiles.value : latest.value;
          const left = existing.filter(p => p.name !== profile.name || p.unit !== unit);
          // Load buttons are numbered by place among this unit's profiles, which a name could not make a safe id.
          const place = left.filter(p => p.unit === unit).length > at ? at : at - 1;
          // A refused delete keeps the profile and its focused button, and must leave no request for a later render.
          if (persistProfiles(left)) focusAfter.current = { profile: place < 0 ? undefined : place };
        }}>Delete {profile.name}</button>
      </div>)}
      <p className="text-xs text-slate-500">Showing {unit} profiles only. Other units remain saved separately.</p>
      {/* Every save or delete returns a new preference, so a notice standing from the last unsaved change is said again. */}
      <LiveStatus message={profiles.notice} repeat={profiles} className="text-sm text-warn" />
      {profileError && <p role="alert" className="text-sm text-warn">{profileError}</p>}
    </section>
    <form aria-label="Plate calculator" noValidate className="mt-4 space-y-4" onSubmit={event => {
      event.preventDefault(); setResult(calculatePlates(target, bar, inventory));
    }}>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div><label htmlFor={`${id}-target`} className="text-sm text-slate-300">Total target weight ({unit})</label>
          <input id={`${id}-target`} inputMode="decimal" maxLength={20} className={inputClass} value={target}
            onChange={event => { setTarget(event.target.value); setResult(null); }} /></div>
        <div><label htmlFor={`${id}-bar`} className="text-sm text-slate-300">Bar weight ({unit})</label>
          <input id={`${id}-bar`} inputMode="decimal" maxLength={20} className={inputClass} value={bar}
            onChange={event => { setBar(event.target.value); setResult(null); }} /></div>
      </div>
      <fieldset className="min-w-0 space-y-3">
        <legend className="text-sm font-semibold text-slate-300">Plate inventory</legend>
        {/* Each field starts at 6rem, room for a weight such as "1234.125", so Remove wraps instead of squeezing them. */}
        {inventory.map((entry, index) => <div key={index} className="flex flex-wrap items-end gap-3">
          <div className="min-w-0 flex-[1_1_6rem]"><label htmlFor={`${id}-plate-${index}`} className="text-sm text-slate-300">Plate weight {index + 1} ({unit})</label>
            <input id={`${id}-plate-${index}`} inputMode="decimal" maxLength={20} className={inputClass} value={entry.weight}
              onChange={event => changeInventory(index, 'weight', event.target.value)} /></div>
          <div className="min-w-0 flex-[1_1_6rem]"><label htmlFor={`${id}-pairs-${index}`} className="text-sm text-slate-300">Available pairs {index + 1}</label>
            <input id={`${id}-pairs-${index}`} inputMode="numeric" maxLength={3} className={inputClass} value={entry.pairs}
              onChange={event => changeInventory(index, 'pairs', event.target.value)} /></div>
          <button type="button" className="btn-ghost" aria-label={`Remove plate denomination ${index + 1}`}
            onClick={() => {
              focusAfter.current = { plate: index + 1 < inventory.length ? index : index - 1 };
              setInventory(previous => previous.filter((_, i) => i !== index)); setResult(null);
            }}>Remove</button>
        </div>)}
        <button type="button" ref={addButton} className="btn-ghost" disabled={inventory.length >= 12}
          onClick={() => {
            if (inventory.length + 1 >= 12) focusAfter.current = { plate: inventory.length };
            setInventory(previous => [...previous, { weight: '', pairs: '0' }]); setResult(null);
          }}>Add denomination</button>
      </fieldset>
      <p className="text-xs text-slate-500">Up to 12 denominations, 100 pairs each, weights 0–10000 with up to 3 decimals; plate weights must be positive. Very fine-grained weight ranges may exceed the calculation limit.</p>
      <button type="submit" className="btn-ghost">Calculate plates</button>
    </form>
    {/* Both answer regions stay in the open panel, empty and out of the layout until an answer: a screen reader
        announces a region's changes, not a region inserted with its content. A refused input is an alert instead. */}
    <output className={exact && !exactBlank ? 'mt-4 block space-y-2 text-sm text-slate-300' : 'sr-only'} aria-live="polite">
      {exact && !exactBlank && <><p className="font-semibold text-white">Resulting total: {exact.total} {unit}</p>
      {exact.plates.length ? <><p>Plates per side (fewest plates for an exact total):</p>
        <ul role="list" className="list-inside list-disc">{exact.plates.map(plate => <li key={plate.weight}>{plate.count} × {plate.weight} {unit}</li>)}</ul>
        <p>Load the same plates on both sides.</p></> : <p>Bar only — no plates needed.</p>}</>}
    </output>
    <LiveStatus message={result?.status === 'unattainable' ? result.message : ''} repeat={result} className="mt-4 text-sm text-slate-300" />
    {result?.status === 'invalid' && <p role="alert" className="mt-4 text-sm text-slate-300">{result.message}</p>}
    </>}
  </details>;
}
