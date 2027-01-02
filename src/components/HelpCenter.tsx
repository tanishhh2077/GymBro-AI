import { useId, useLayoutEffect, useRef, useState } from 'react';
import archivoLicense from '@/assets/archivo-OFL.txt?raw';
import interLicense from '@/assets/inter-OFL.txt?raw';
import barlowLicense from '@/assets/BARLOW-OFL.txt?raw';
import { APP_NAME, COACH_NAME } from '@/core/names';
import uiLicense from './shadcn-LICENSE.txt?raw';
import { countOf } from './trainingDetailText';
import dependencyLicenses from './ui-dependency-LICENSE.txt?raw';
import packageNotices from './third-party-notices.txt?raw';

const TOPICS = [
  {
    title: 'Logging workouts and sets',
    paragraphs: [
      'On Home, tap a muscle on the body to see how its main lift is going. The line above Lift says what comes next and, when you select it, why. The days trained at the top open History, and Check form opens Analyze.',
      'On Home, select Lift. Pick a workout, repeat your last one, or select Start new and tap the muscles you want. Your goal, weekly plan and anything to work around are in Settings, under You and your plan. Check the exercise list, select Start workout, then adjust the weight and reps of each set and select Done. More holds warm-up sets, effort, rest and supersets.',
      'Full form, at the top of the Lift screen, shows a whole workout on one page: choose lb or kg as the weight unit, select Start workout, then add exercises and log each set with its reps and weight. Use 0 for no added load. For a bodyweight exercise, open Exercise settings and tick Bodyweight exercise: the weight is then added load, with 0 for bodyweight only and a negative number for assistance. Regular and Warm-up labels describe your manual entries; they are not analysis results.',
      'Only a successful save adds a set. Select Finish workout to include it in History and Progress. To correct or remove a finished workout, open it in History and select Edit completed workout or Delete workout. Summary volume includes warm-up sets but leaves out bodyweight exercises; personal records use Regular sets from completed workouts. Exercise names and lb/kg groups remain separate.',
      'An unfinished workout can be resumed after reload when local storage is working. Check visible save errors before leaving.',
      'After each set, a rest countdown starts and you can change or skip it. In the full form, start the rest timer yourself, or turn on Start rest automatically after logging a set in Timer options. Each exercise’s Default rest, in Exercise settings, is remembered on this device for that exact exercise name. The timer and its options reset on reload or a new workout. Completion appears in the app; optional sound and vibration depend on the device, and a background alert is not guaranteed.',
    ],
  },
  {
    title: 'Why a number was refused',
    paragraphs: [
      'Number fields for weights, body measurements and times take a point for decimals, such as 22.5. Some keypads type a comma instead, and a number field can drop it without a warning, so 22,5 could be saved as 225. When a field does not accept a typed or pasted character, the app shows a message under the field, refuses the save and keeps what you typed. Select the value and retype it with a point for decimals, or delete it.',
      'A pasted number is accepted when the field keeps all of it, such as 5 or +5. A paste with a comma, units or other words, such as 22.5 kg, is flagged the same way. The rest timer’s custom minutes and seconds take whole numbers.',
    ],
  },
  {
    title: 'Routines and exercise choices',
    paragraphs: [
      'Routines, in Settings, are saved templates with ordered exercises and optional set, rep and weight targets. Starting a routine creates a fresh workout with no logged sets. Targets are plans, not completed work. Editing a routine does not rewrite workouts already started from it.',
      'Browse the exercise library or type your own name. Equipment filters apply to built-in catalog entries; custom names remain searchable because their equipment is unknown. Star an exercise to put it first among matching results. Favorites stay on this device and are not part of backup or account sync.',
      'Logging an exercise name does not mean video analysis supports that exercise. The Analyze tab offers 31 catalog exercises, all unvalidated. Choose an exercise for its main joint angle and recommended camera view.',
    ],
  },
  {
    title: 'Backup and restore',
    paragraphs: [
      'Open Settings (the gear icon), then Backup and restore, and select Export backup to save your workouts, routines, goals, body log, exercise notes and active workout as a JSON file. Keep a copy somewhere you control before clearing browser or app data. Browser export requests a download; the installed app opens the share sheet.',
      'Choose a backup file, review the Restore preview, then select Restore additions. Restore adds new records and skips identical records; it never changes or deletes what is already saved here. If the backup holds a different version of a workout, routine, goal or body entry saved here, the restore stops and saves nothing, and the conflict message names that record. If the backup holds a different active workout, finish or discard the workout open here first. Where you already have a goal or a different note for an exercise, yours is kept and the backup’s is skipped. If your saved records change after the preview, choose the backup file again.',
      'Export workout CSV saves every completed set, including warm-ups, for a spreadsheet; use a JSON backup to restore. Import workout CSV adds workouts from a Strong, Hevy or FitNotes CSV after you review a preview. Enter the source UTC offset first, and for Strong the file’s weight unit. Only some versions of those exports are supported, and a bodyweight, assisted, timed or distance set stops the whole import. Importing the same sessions again skips identical workouts; a changed session conflicts and nothing is saved.',
      'Backups contain manual workout records, not videos, pose data, favorites, rest defaults or rest timer state. Physical-phone file flows still need verification.',
      `In the phone app, ${APP_NAME} also keeps a safety copy of your workouts in its private storage. If the phone ever clears the app’s storage, the app offers to restore from that copy when it opens. Deleting the app deletes the copy too, so keep a backup file elsewhere. Backup and restore shows whether this device agreed to keep the app’s data when storage runs low. If saved workouts cannot be opened, the error offers to save the unreadable data as a file for repair.`,
    ],
  },
  {
    title: 'Privacy, storage and your account',
    paragraphs: [
      'Workouts are saved on this device first, so logging works without a connection. When you are signed in, workouts, routines, goals, exercise notes and training answers also sync to your account by themselves. Body weight, measurements and personal details are not uploaded, so keep a backup file for those.',
      `If your phone backs itself up to iCloud or Google, that backup can include what ${APP_NAME} keeps on the phone. You control it in the phone’s own settings.`,
      `If you connect an OpenAI or Anthropic account to ${COACH_NAME}, questions the built-in answers don’t cover go to that company with some of your training. Settings, You and your plan shows what is sent, and you can disconnect there.`,
      'If you change the same workout on two devices, sync keeps the sets logged on both. For any other detail changed on both, the device that syncs last keeps its version. Account in Settings shows when workouts last synced.',
      'Signing out keeps your workouts on this device and opens them again when you sign back in. Delete account removes your workouts and details from your account and from the device you delete it on. Other devices keep their own copy until you delete it there.',
      'Selecting a video gives the app local access; it does not upload the video to a server. Pose processing uses the on-device model and runtime. Analysis and links to logged sets last only for the session and are not saved in workout records.',
    ],
  },
  {
    title: 'Your health and safety',
    paragraphs: [
      `${APP_NAME} is for general fitness and wellness. It isn’t a medical device, and it can’t diagnose, treat or prevent an injury or illness. Nothing in it, including ${COACH_NAME}’s answers, replaces a doctor or physio.`,
      'Talk to a doctor before you start or change how you train if you have a health condition, are pregnant or recently gave birth, are recovering from an injury or surgery, or take medicine that affects exercise.',
      'Stop if you have chest pain, trouble breathing, faintness or sudden severe pain. If it is happening now, call your local emergency number.',
      'Suggested weights, sets, rest times and plans are starting points. Choose what you can control, and use safety bars or a spotter for heavy lifts.',
      'Sleep debt, energy, likely future lifts and body shapes are estimates and can be wrong.',
    ],
  },
  {
    title: 'Filming an exercise video',
    paragraphs: [
      'Choose one MP4 or MOV video of one exercise set. Follow the selected exercise\'s recommended camera view; it is filming advice, not an automatically verified view. Keep the camera steady with even, adequate light. Keep your whole body, including hands and feet, in frame throughout the set.',
      'If you use a bar, keep its path visible so you can review it yourself; the app does not track the bar. Other people, including a spotter, can confuse the pose estimate. Body parts hidden from view may produce missing or incorrect landmarks.',
      'The current input limits are 100 MiB, 60 seconds, a maximum long edge of 1920 pixels and at most 2,073,600 pixels per frame. A file extension alone does not guarantee the device can decode the video.',
    ],
  },
  {
    title: 'Understanding video observations',
    paragraphs: [
      'The overlay shows estimated body landmarks at sampled video times. Main-joint traces and lowest/highest angles describe 2D image-space observations, not validated technique, per-rep range of motion or ground-truth 3D biomechanics.',
      'Available sample counts are not confidence scores. Missing observations are shown as unavailable; extreme values can include tracking errors. The app counts reps only for squats, as a test that can be wrong. It does not give a form score or diagnose injuries. A clear overlay does not establish correct form.',
      'The app doesn’t keep your videos. If you choose Keep this squat, it saves how you moved and the day, so you can compare later. That isn’t uploaded, and you can delete it.',
      'Processing time describes this run on this device, not a performance benchmark. Real-exercise acceptance and physical-phone behavior remain unverified.',
    ],
  },
];

// An iPhone keyboard types a curly apostrophe and most Android keyboards a straight one, and the text has both.
const searchable = (text: string) => text.toLowerCase().replace(/[\u2018\u2019\u02bc]/g, "'");

export function HelpCenter({ onClose }: { onClose: () => void }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    heading.current?.focus({ preventScroll: true });
    if (document.scrollingElement) document.scrollingElement.scrollTop = 0;
  }, []);
  const searchId = useId();
  const [query, setQuery] = useState('');
  const terms = searchable(query).trim().split(/\s+/).filter(Boolean);
  const matches = TOPICS.filter(topic => {
    const text = searchable(`${topic.title} ${topic.paragraphs.join(' ')}`);
    return terms.every(term => text.includes(term));
  });
  return <section aria-label="Help center" className="mx-auto w-full max-w-3xl space-y-5">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h1 ref={heading} tabIndex={-1} className="font-display text-2xl font-bold text-white outline-none">Help</h1>
      <button type="button" className="btn-ghost" onClick={onClose}>Back to Home</button>
    </div>
    <p className="text-sm text-slate-400">Find guidance for logging, number entry, routines, backups, privacy and exercise video observations.</p>
    <div>
      <label htmlFor={searchId} className="text-sm text-slate-300">Search help</label>
      <input id={searchId} type="search" maxLength={120} value={query} onChange={event => setQuery(event.target.value)}
        placeholder="Search a topic or question"
        className="mt-1 w-full rounded-lg border border-white/15 bg-ink-950 px-3 py-2 text-base text-white" />
      {query && <button type="button" className="btn-ghost mt-2" onClick={() => setQuery('')}>Clear search</button>}
    </div>
    <p role="status" className="text-sm text-slate-400">{matches.length ? countOf(matches.length, 'help topic') : 'No help topics match. Try fewer words or clear your search.'}</p>
    {matches.map(topic => <article key={topic.title} className="space-y-3 rounded-xl border border-white/10 bg-ink-900 p-4">
      <h2 className="text-lg font-semibold text-white">{topic.title}</h2>
      {topic.paragraphs.map(paragraph => <p key={paragraph} className="text-sm leading-relaxed text-slate-300">{paragraph}</p>)}
    </article>)}
    <details className="border-t border-white/10 text-sm text-slate-400">
      <summary>3D body credits</summary>
      <div className="space-y-2 text-xs leading-relaxed">
        <p>Bodies: Blender Studio Human Base Meshes v1.4.1, by Dan Ulrich and team. Public domain (CC0). Posed, clothed and given hair for this app.</p>
        <p>Muscle map: adapted from Z-Anatomy and BodyParts3D, under <a className="underline underline-offset-4" href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noreferrer">CC BY-SA 4.0</a>. The figure files that carry it are shared under the same license.</p>
        <p>Heart and brain: BodyParts3D, © The Database Center for Life Science, via open-anatomy-3d, under <a className="underline underline-offset-4" href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a>. Simplified for this app.</p>
      </div>
    </details>
    <details className="border-t border-white/10 text-sm text-slate-400">
      <summary>Typeface license</summary>
      <pre className="whitespace-pre-wrap break-words font-sans text-xs leading-relaxed">{archivoLicense}{'\n\n'}{barlowLicense}{'\n\n'}{interLicense}</pre>
    </details>
    <details className="border-t border-white/10 text-sm text-slate-400">
      <summary>Software licenses</summary>
      <pre className="whitespace-pre-wrap break-words font-sans text-xs leading-relaxed">{uiLicense}{'\n\n'}{dependencyLicenses}{'\n\n'}{packageNotices}</pre>
    </details>
  </section>;
}
