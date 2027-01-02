import { Capacitor, CapacitorHttp } from '@capacitor/core';
import { ANSWER_SCHEMA, type MindRequest, type MitraMind } from '@/core/mitraMind';

/** An AI account the person brings: their key, their bill. The key's own beginning says whose it is. */
export type Provider = 'openai' | 'anthropic';
export const PROVIDER_NAMES: Readonly<Record<Provider, string>> = { openai: 'ChatGPT’s models', anthropic: 'Claude' };
export const COMPANIES: Readonly<Record<Provider, string>> = { openai: 'OpenAI', anthropic: 'Anthropic' };
export const providerOf = (key: string): Provider | null => /^sk-ant-[\w-]{20,}$/.test(key) ? 'anthropic' : /^sk-[\w-]{20,}$/.test(key) ? 'openai' : null;

export type OnlineProblem = 'key' | 'money' | 'busy' | 'offline' | 'failed';
export class OnlineError extends Error { override name = 'OnlineError'; constructor(readonly problem: OnlineProblem) { super(`The AI account could not answer: ${problem}.`); } }

const MODELS: Readonly<Record<Provider, string>> = { openai: 'gpt-6.2-sol', anthropic: 'claude-opus-5-6' };
const HOSTS: Readonly<Record<Provider, string>> = { openai: 'https://api.openai.com/v1', anthropic: 'https://api.anthropic.com/v1' };
const WAIT = 30_000;
function headersFor(provider: Provider, key: string): Record<string, string> {
  return { 'Content-Type': 'application/json', ...(provider === 'openai' ? { Authorization: `Bearer ${key}` }
    : { 'x-api-key': key, 'anthropic-version': '2026-10-21', ...(Capacitor.isNativePlatform() ? {} : { 'anthropic-dangerous-direct-browser-access': 'true' }) }) };
}
type Send = (url: string, options: { method: 'GET' | 'POST'; headers: Record<string, string>; body?: unknown; signal?: AbortSignal }) => Promise<{ status: number; data: unknown }>;
/** On a phone the request goes through iOS or Android, which has no cross-site rules to trip over. */
const send: Send = async (url, { method, headers, body, signal }) => {
  if (Capacitor.isNativePlatform()) {
    const { status, data } = await CapacitorHttp.request({ url, method, headers, data: body, connectTimeout: WAIT, readTimeout: WAIT });
    return { status, data: typeof data === 'string' ? JSON.parse(data) : data };
  }
  const response = await fetch(url, { method, headers, signal, credentials: 'omit', referrerPolicy: 'no-referrer', ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  return { status: response.status, data: await response.json() };
};
async function request(provider: Provider, key: string, path: string, body?: unknown, signal?: AbortSignal, via: Send = send): Promise<unknown> {
  let answer: Awaited<ReturnType<Send>>;
  // The cause is left out on purpose: it can carry the request, and the key with it.
  try { answer = await via(`${HOSTS[provider]}${path}`, { method: body === undefined ? 'GET' : 'POST', headers: headersFor(provider, key), body, signal }); } catch { throw new OnlineError('offline'); }
  const { status, data } = answer;
  if (status >= 200 && status < 300) return data;
  const code = (data as { error?: { code?: unknown; type?: unknown } } | null)?.error;
  throw new OnlineError(status === 401 || status === 403 ? 'key' : status === 402 || code?.code === 'insufficient_quota' || code?.type === 'billing_error' ? 'money' : status === 429 || status === 529 ? 'busy' : 'failed');
}

/** Asks for the list of models, which costs nothing, to learn whether the key works. */
export async function checkKey(provider: Provider, key: string, via?: Send): Promise<void> { await request(provider, key, '/models', undefined, undefined, via); }

interface Part { readonly type?: unknown; readonly text?: unknown }
/** The answer's text, or null when the model refused, was cut off or sent something else. */
function textOf(provider: Provider, data: unknown): string | null {
  const body = data as { status?: unknown; output?: readonly { type?: unknown; content?: readonly Part[] }[]; stop_reason?: unknown; content?: readonly Part[] } | null;
  const parts = provider === 'openai' ? body?.status === 'completed' && Array.isArray(body.output) ? body.output.flatMap(item => item.type === 'message' && Array.isArray(item.content) ? item.content as readonly Part[] : []) : []
    : body?.stop_reason === 'end_turn' && Array.isArray(body.content) ? body.content as readonly Part[] : [];
  const text = parts.filter(part => part.type === (provider === 'openai' ? 'output_text' : 'text') && typeof part.text === 'string').map(part => part.text as string).join('');
  return text || null;
}
function bodyFor(provider: Provider, { instructions, prompt }: MindRequest): unknown {
  return provider === 'openai'
    ? { model: MODELS.openai, store: false, max_output_tokens: 4000, instructions, input: prompt, text: { format: { type: 'json_schema', name: 'answer', strict: true, schema: ANSWER_SCHEMA } } }
    : { model: MODELS.anthropic, max_tokens: 4000, system: instructions, messages: [{ role: 'user', content: prompt }], output_config: { effort: 'low', format: { type: 'json_schema', schema: ANSWER_SCHEMA } } };
}
export const onlineMind = (provider: Provider, key: string, via?: Send): MitraMind => async (asked, signal) => {
  const text = textOf(provider, await request(provider, key, provider === 'openai' ? '/responses' : '/messages', bodyFor(provider, asked), signal, via));
  if (!text) return null;
  try { return JSON.parse(text) as unknown; } catch { return null; }
};
