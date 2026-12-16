// The rest timer's custom fields take whole minutes and seconds, so the weight fields' advice about a point would mislead.
export const DURATION_DROPPED_TEXT = {
  minutes: 'A typed character was not accepted, so the minutes may be wrong. Select the minutes and retype them as a whole number.',
  seconds: 'A typed character was not accepted, so the seconds may be wrong. Select the seconds and retype them as a whole number.',
  both: 'A typed character was not accepted, so the minutes and seconds may be wrong. Select each and retype it as a whole number.',
} as const;
