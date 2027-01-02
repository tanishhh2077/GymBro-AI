// Writes the licence notices Help shows for every npm package the app ships with.
// Run `node scripts/third-party-notices.mjs` after changing a runtime dependency.
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
export const NOTICES = 'src/components/third-party-notices.txt';

/** Installed runtime packages, as "name version". Type declarations are not part of the built app. */
export function runtimePackages(lock) {
  return Object.entries(lock.packages).flatMap(([path, entry]) => {
    const name = path.split('node_modules/').at(-1);
    return !path || entry.dev || entry.devOptional || entry.optional || name.startsWith('@types/') ? [] : [{ path, id: `${name} ${entry.version}`, license: entry.license }];
  }).sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}

function licenseText({ path, id, license }) {
  const folder = join(root, path), files = readdirSync(folder).filter(file => /^(licen[cs]e|notice|copying)/i.test(file)).sort();
  if (files.length) return files.map(file => readFileSync(join(folder, file), 'utf8').replace(/\r\n/g, '\n').trim()).join('\n\n');
  // A few packages name their licence without including its text.
  const { author, homepage, repository } = JSON.parse(readFileSync(join(folder, 'package.json'), 'utf8'));
  const source = homepage ?? (typeof repository === 'string' ? repository : repository?.url);
  const who = typeof author === 'string' ? author : author?.name;
  return `${id}: ${license} license${who ? `, by ${who}` : ''}${source ? `, ${source}` : ''}. The package includes no license file; the ${license} text appears with other packages here.`;
}

export function noticesText(packages) {
  const byText = new Map();
  for (const item of packages) { const text = licenseText(item); byText.set(text, [...(byText.get(text) ?? []), item.id]); }
  return `${[...byText].map(([text, ids]) => `${ids.join('\n')}\n\n${text}`).join('\n\n----------\n\n')}\n`;
}

if (process.argv[1] && existsSync(process.argv[1]) && fileURLToPath(import.meta.url) === process.argv[1]) {
  writeFileSync(join(root, NOTICES), noticesText(runtimePackages(JSON.parse(readFileSync(join(root, 'package-lock.json'), 'utf8')))));
}
