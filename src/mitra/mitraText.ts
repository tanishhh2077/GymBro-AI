import type { MitraMemory } from '@/core/mitraMemory';
import type { MitraState } from '@/store/mitraStore';
import { COMPANIES } from './onlineMind';

export const thingsKept = ({ notes, daysOff, datesOff, moves, today, life, sore, path }: MitraMemory) => notes.length + daysOff.length + datesOff.length + moves.length + (today ? 1 : 0) + (life ? 1 : 0) + (path ? 1 : 0) + new Set(sore?.map(mark => mark.spot)).size;
export const memoryText = (memory: MitraMemory) => { const things = thingsKept(memory); return things === 0 ? 'Nothing yet' : things === 1 ? '1 thing' : `${things} things`; };
export const aiText = ({ online, phone }: Pick<MitraState, 'online' | 'phone'>) => online ? `Your ${COMPANIES[online]} account` : phone === 'ready' ? 'The iPhone’s own AI' : 'Built-in answers';
