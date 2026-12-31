import type { PersonalDetails } from '@/types/training';
import type { WeightUnit } from '@/types/workout';

export interface AboutFields { name: string; height: string; feet: string; inches: string; weight: string; born: string }
export type AboutField = keyof AboutFields;
const POUND = 2.20462, INCH = 2.54;
const tidy = (value: number) => String(Math.round(value * 10) / 10);

/** A typed number, with a comma or a point; null when it is not one. */
function read(text: string): number | null {
  const plain = text.trim().replace(',', '.');
  return /^\d{1,4}(\.\d*)?$/.test(plain) ? Number(plain) : null;
}
const imperialHeight = (inches: number) => { const whole = Math.round(inches); return { feet: String(Math.floor(whole / 12)), inches: String(whole % 12) }; };

export function fieldsFrom(about: PersonalDetails, unit: WeightUnit): AboutFields {
  const { height, lengthUnit, weight, birthYear } = about, metric = unit === 'kg';
  const cm = height === undefined ? undefined : lengthUnit === 'in' ? height * INCH : height;
  return { name: about.name ?? '', born: birthYear === undefined ? '' : String(birthYear), feet: '', inches: '',
    height: cm === undefined || !metric ? '' : tidy(cm), ...(cm === undefined || metric ? {} : imperialHeight(cm / INCH)),
    weight: weight === undefined ? '' : about.unit === unit ? String(weight) : tidy(metric ? weight / POUND : weight * POUND) };
}
/** The same person in the other units. What cannot be read is left out rather than guessed. */
export function switchUnits(fields: AboutFields, to: WeightUnit): AboutFields {
  const { details } = readAbout(fields, to === 'kg' ? 'lb' : 'kg', Infinity);
  return { ...fieldsFrom({ ...details }, to), name: fields.name, born: fields.born };
}

/** The details as they would be saved, or the first field to correct and what to say about it. */
export function readAbout(fields: AboutFields, unit: WeightUnit, thisYear: number): { details: PersonalDetails; problem?: { field: AboutField; text: string } } {
  const metric = unit === 'kg', details: { -readonly [K in keyof PersonalDetails]: PersonalDetails[K] } = {};
  let problem: { field: AboutField; text: string } | undefined;
  const wrong = (field: AboutField, text: string) => { problem ??= { field, text }; };
  const name = fields.name.replace(/\s+/g, ' ').trim();
  if (name) details.name = name;
  if (metric ? fields.height.trim() : fields.feet.trim() || fields.inches.trim()) {
    const feet = read(fields.feet || '0'), inches = read(fields.inches || '0');
    const height = metric ? read(fields.height) : feet === null || inches === null || inches >= 12 ? null : feet * 12 + inches;
    if (height === null || height < (metric ? 90 : 36) || height > (metric ? 250 : 98)) wrong(metric ? 'height' : 'feet', metric ? 'Enter your height in centimeters, such as 175.' : 'Enter your height in feet and inches, such as 5 and 9.');
    else { details.height = height; details.lengthUnit = metric ? 'cm' : 'in'; }
  }
  if (fields.weight.trim()) {
    const weight = read(fields.weight);
    if (weight === null || weight < (metric ? 25 : 55) || weight > (metric ? 400 : 880)) wrong('weight', metric ? 'Enter your weight in kilograms, such as 72.' : 'Enter your weight in pounds, such as 160.');
    else { details.weight = weight; details.unit = unit; }
  }
  if (fields.born.trim()) {
    const born = Number(fields.born);
    if (!/^\d{4}$/.test(fields.born.trim()) || born < 1900 || born > thisYear) wrong('born', 'Enter the year you were born, such as 1998.');
    else details.birthYear = born;
  }
  return { details, ...(problem ? { problem } : {}) };
}
