import type { WeightUnit } from '@/types/workout';
import { unbroken } from './trainingDetailText';
import { weightParts } from './weightText';

/** The other unit in small text after a logged weight. The conversion is display only and never stored. */
export function AlternateWeight({ weight, unit, bodyweight = false }: { weight: number; unit: WeightUnit; bodyweight?: boolean }) {
  const { alternate } = weightParts(weight, unit, bodyweight);
  if (!alternate) return null;
  // Callers place this right after an unbroken weight with no space, so <wbr> keeps a line break possible between the two.
  return <><wbr /><span className="ml-1 text-xs font-normal text-slate-500">{unbroken(`≈ ${alternate}`)}</span></>;
}
