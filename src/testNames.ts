/**
 * Label in Name (WCAG 2.5.3): a voice-control user says the words they see, so a control's accessible name must
 * contain its visible words, in the same order. jsdom computes no accessible names, so this follows the parts of the
 * accessible-name rules the app uses: aria-labelledby, aria-label, an associated <label>, then the control's own text.
 */

const CONTROLS = 'button, a[href], summary, input:not([type="hidden"]), select, textarea, '
  + '[role="button"], [role="link"], [role="checkbox"], [role="radio"], [role="switch"], [role="tab"], [role="menuitem"]';

/** Text a sighted reader sees inside `node`: screen-reader-only text and hidden elements are left out, and so is
 * aria-hidden text, which the app uses for decorative glyphs (chevrons, stars, counts the name already states). */
function seenText(node: Node, skip?: Element): string {
  if (node === skip) return '';
  if (node.nodeType === Node.TEXT_NODE) return node.textContent ?? '';
  if (!(node instanceof Element)) return '';
  if (node.getAttribute('aria-hidden') === 'true' || node.classList.contains('sr-only') || node.hasAttribute('hidden')) return '';
  if (node instanceof HTMLSelectElement || node instanceof HTMLTextAreaElement) return '';
  return [...node.childNodes].map(child => seenText(child, skip)).join(' ');
}

/** Text a screen reader takes from content: aria-hidden is left out, screen-reader-only text stays. */
function spokenText(node: Node, skip?: Element): string {
  if (node === skip) return '';
  if (node.nodeType === Node.TEXT_NODE) return node.textContent ?? '';
  if (!(node instanceof Element)) return '';
  if (node.getAttribute('aria-hidden') === 'true' || node.hasAttribute('hidden')) return '';
  if (node instanceof HTMLSelectElement || node instanceof HTMLTextAreaElement) return '';
  return [...node.childNodes].map(child => spokenText(child, skip)).join(' ');
}

const isField = (element: Element): element is HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement =>
  element instanceof HTMLInputElement || element instanceof HTMLSelectElement || element instanceof HTMLTextAreaElement;

/** The accessible name assistive technology uses for `element`. */
export function accessibleName(element: Element): string {
  const labelledBy = element.getAttribute('aria-labelledby')?.trim();
  if (labelledBy) {
    const text = labelledBy.split(/\s+/).map(id => document.getElementById(id)).filter(Boolean)
      .map(target => spokenText(target!)).join(' ');
    if (text.trim()) return text.trim();
  }
  const label = element.getAttribute('aria-label')?.trim();
  if (label) return label;
  if (isField(element)) {
    if (element instanceof HTMLInputElement && ['button', 'submit', 'reset'].includes(element.type)) return element.value;
    const text = [...element.labels ?? []].map(owner => spokenText(owner, element)).join(' ').trim();
    if (text) return text;
  } else {
    const text = spokenText(element).trim();
    if (text) return text;
  }
  return element.getAttribute('title')?.trim() ?? '';
}

/** The words a sighted reader sees as the control's label. */
export function visibleLabel(element: Element): string {
  if (isField(element)) {
    if (element instanceof HTMLInputElement && ['button', 'submit', 'reset'].includes(element.type)) return element.value;
    return [...element.labels ?? []].map(owner => seenText(owner, element)).join(' ');
  }
  return seenText(element);
}

/** Lower-case letter and number runs; spacing and punctuation never decide whether a name matches. */
export const words = (text: string) => text.normalize('NFKC').toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];

/** Whether `name` holds every visible word, together and in order. Controls with no visible words (icons) pass. */
export function nameHoldsLabel(name: string, label: string): boolean {
  const seen = words(label); const spoken = words(name);
  if (!seen.length) return true;
  for (let start = 0; start + seen.length <= spoken.length; start++) {
    if (seen.every((word, index) => spoken[start + index] === word)) return true;
  }
  return false;
}

export interface NameMismatch { visible: string; name: string; html: string }
/** A control left alone on purpose, matched by its visible words and its name, and by `when` if given. */
export interface NameExemption { visible: RegExp; name: RegExp; reason: string; when?: (visible: string, name: string) => boolean }

const tidy = (text: string) => text.replace(/\s+/g, ' ').trim();

/** Every control under `root` whose name leaves out its visible words, except the listed exemptions. */
export function labelInNameMismatches(root: ParentNode, exemptions: readonly NameExemption[] = []): NameMismatch[] {
  return [...root.querySelectorAll(CONTROLS)].flatMap(element => {
    const visible = tidy(visibleLabel(element)); const name = tidy(accessibleName(element));
    if (nameHoldsLabel(name, visible)) return [];
    if (exemptions.some(exemption => exemption.visible.test(visible) && exemption.name.test(name)
      && (exemption.when?.(visible, name) ?? true))) return [];
    return [{ visible, name, html: element.outerHTML.slice(0, 160) }];
  });
}
