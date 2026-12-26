/**
 * Screen-reader structure checks for rendered screens. A screen-reader user moves through a screen by its
 * headings and landmarks (main, navigation, named regions) and hears live regions (status, alert) speak.
 * jsdom has no accessibility tree, so these checks read the ARIA attributes and elements that browsers
 * map into one, and skip what a browser would leave out of it: hidden, aria-hidden and inert subtrees and
 * the body of a closed <details>. Tailwind's `hidden` class is display:none at phone width, so it counts
 * as hidden; styles from index.css are not loaded.
 */

const LIVE = '[aria-live], [role="status"], [role="alert"], [role="log"], [role="timer"], [role="marquee"]';
const LANDMARK_ROLES = ['banner', 'complementary', 'contentinfo', 'form', 'main', 'navigation', 'region', 'search'];

export function isExposed(element: Element) {
  for (let node: Element | null = element; node; node = node.parentElement) {
    if (node.hasAttribute('hidden') || node.getAttribute('aria-hidden') === 'true' || node.hasAttribute('inert')) return false;
    if (node.classList.contains('hidden') || (node as HTMLElement).style?.display === 'none') return false;
    const details = node.parentElement;
    if (details?.tagName === 'DETAILS' && !(details as HTMLDetailsElement).open && node.tagName !== 'SUMMARY') return false;
  }
  return true;
}

function idText(ids: string | null) {
  return (ids ?? '').trim().split(/\s+/).filter(Boolean).map(id => document.getElementById(id)?.textContent?.trim() ?? '').join(' ').trim();
}

/** The name a landmark or dialog gets from aria-labelledby or aria-label; landmarks do not take a name from their content. */
export function labelOf(element: Element) {
  return idText(element.getAttribute('aria-labelledby')) || element.getAttribute('aria-label')?.trim() || '';
}

function headingLevel(element: Element) {
  const tag = /^H([1-6])$/.exec(element.tagName);
  if (tag) return Number(tag[1]);
  return element.getAttribute('role') === 'heading' ? Number(element.getAttribute('aria-level') ?? 2) : 0;
}

/** The landmark role a browser maps the element to, or '' when it is not a landmark. */
export function landmarkRole(element: Element) {
  const role = element.getAttribute('role');
  if (role) return LANDMARK_ROLES.includes(role) ? role : '';
  const named = !!labelOf(element);
  switch (element.tagName) {
    case 'MAIN': return 'main';
    case 'NAV': return 'navigation';
    case 'ASIDE': return 'complementary';
    case 'SECTION': return named ? 'region' : '';
    case 'FORM': return named ? 'form' : '';
    // <header> and <footer> are banner and contentinfo only outside sectioning content and main.
    case 'HEADER': case 'FOOTER':
      return element.parentElement?.closest('article, aside, main, nav, section') ? '' : element.tagName === 'HEADER' ? 'banner' : 'contentinfo';
    default: return '';
  }
}

export function politeness(element: Element, live = element.getAttribute('aria-live')): 'off' | 'polite' | 'assertive' {
  if (live === 'off' || live === 'polite' || live === 'assertive') return live;
  const role = element.getAttribute('role');
  if (role === 'alert') return 'assertive';
  if (role === 'status' || role === 'log') return 'polite';
  return 'off';
}

const describe = (element: Element) => {
  const role = element.getAttribute('role');
  const text = (labelOf(element) || element.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 60);
  return `<${element.tagName.toLowerCase()}${role ? ` role=${role}` : ''}> "${text}"`;
};

export interface Structure {
  /** Heading outline, one "hN text" entry per exposed heading. */
  headings: string[];
  /** Exposed landmarks as "role name". */
  landmarks: string[];
  problems: string[];
}

/**
 * Check headings, landmarks and live regions on the screen as a screen reader would meet it. With a
 * modal dialog open the page behind it is aria-hidden, so the dialog is the screen and its own title
 * starts the outline; otherwise the page must have exactly one h1, named `h1`.
 */
export function auditStructure(h1: string | RegExp | null, scope: ParentNode = document.body): Structure {
  const problems: string[] = [];
  const all = [...scope.querySelectorAll('*')];
  const exposed = all.filter(isExposed);
  const dialogs = exposed.filter(element => ['dialog', 'alertdialog'].includes(element.getAttribute('role') ?? '') || element.tagName === 'DIALOG');

  const outline = (within: Element[], label: string, requireH1: boolean) => {
    const headings = within.filter(element => headingLevel(element) > 0);
    const h1s = headings.filter(element => headingLevel(element) === 1);
    if (requireH1) {
      if (h1s.length !== 1) problems.push(`${label}: expected one h1, found ${h1s.length} (${h1s.map(h => `"${h.textContent?.trim()}"`).join(', ')})`);
      const name = h1s[0]?.textContent?.trim() ?? '';
      if (h1 !== null && h1s.length && !(typeof h1 === 'string' ? name === h1 : h1.test(name))) problems.push(`${label}: h1 is "${name}", expected ${String(h1)}`);
      if (headings.length && headingLevel(headings[0]) !== 1) problems.push(`${label}: first heading is h${headingLevel(headings[0])} "${headings[0].textContent?.trim()}", before the h1`);
    }
    for (let i = 1; i < headings.length; i++) {
      const [before, after] = [headingLevel(headings[i - 1]), headingLevel(headings[i])];
      if (after > before + 1) problems.push(`${label}: h${before} "${headings[i - 1].textContent?.trim()}" is followed by h${after} "${headings[i].textContent?.trim()}"`);
    }
    for (const heading of headings) if (!heading.textContent?.trim()) problems.push(`${label}: empty h${headingLevel(heading)}`);
    return headings.map(heading => `h${headingLevel(heading)} ${heading.textContent?.trim().replace(/\s+/g, ' ')}`);
  };

  const inDialog = (element: Element) => dialogs.some(dialog => dialog.contains(element));
  // Radix sets no aria-modal: it marks everything outside an open modal aria-hidden, except live regions and the
  // containers they need, so the hidden tab bar is what shows the page behind is out of reach.
  const modal = dialogs.find(dialog => dialog.getAttribute('aria-modal') === 'true' || dialog.tagName === 'DIALOG')
    ?? (dialogs.length && !exposed.some(element => landmarkRole(element) === 'navigation' && !inDialog(element)) ? dialogs[0] : undefined);
  const headings = modal ? [] : outline(exposed.filter(element => !inDialog(element)), 'page', true);
  for (const dialog of dialogs) {
    const name = labelOf(dialog);
    if (!name) problems.push(`dialog without an accessible name: ${describe(dialog)}`);
    if (dialog.hasAttribute('aria-describedby') && !idText(dialog.getAttribute('aria-describedby'))) problems.push(`dialog "${name}" has an aria-describedby that names no text`);
    if (!dialog.hasAttribute('aria-describedby')) problems.push(`dialog "${name}" has no description`);
    headings.push(...outline(exposed.filter(element => dialog.contains(element)), `dialog "${name}"`, false).map(entry => `[${name}] ${entry}`));
  }

  // Landmarks: one main, a named navigation, and a region only when it has a name.
  const landmarks = exposed.map(element => [element, landmarkRole(element)] as const).filter(([, role]) => role);
  const mains = landmarks.filter(([, role]) => role === 'main');
  if (!modal && mains.length !== 1) problems.push(`expected one main landmark, found ${mains.length}`);
  for (const [element, role] of landmarks) {
    if (role === 'navigation' && !labelOf(element)) problems.push(`unnamed navigation: ${describe(element)}`);
    if (role === 'region' && !labelOf(element)) problems.push(`region without a name: ${describe(element)}`);
  }
  // A reference to a missing or empty element names or describes nothing.
  for (const element of exposed) for (const attribute of ['aria-labelledby', 'aria-describedby']) {
    const ids = element.getAttribute(attribute);
    if (ids === null) continue;
    for (const id of ids.trim().split(/\s+/).filter(Boolean)) {
      if (!document.getElementById(id)) problems.push(`${attribute}="${id}" on ${describe(element)} points at no element`);
    }
  }

  // Live regions: a region inside another speaks its change twice, or with the outer region's politeness.
  for (const region of all.filter(element => element.matches(LIVE) && politeness(element) !== 'off')) {
    const outer = region.parentElement?.closest(LIVE);
    if (outer && politeness(outer) !== 'off') problems.push(`live region ${describe(region)} is inside live region ${describe(outer)}`);
  }
  problems.push(...liveRegionContents(scope));

  return { headings, landmarks: landmarks.map(([element, role]) => `${role} ${labelOf(element)}`.trim()), problems };
}

const CONTROL = 'a[href], button, input, select, textarea, summary, [contenteditable="true"], [tabindex]:not([tabindex="-1"]), '
  + ['button', 'link', 'checkbox', 'radio', 'switch', 'tab', 'menuitem', 'option', 'slider', 'spinbutton', 'combobox', 'textbox']
    .map(role => `[role="${role}"]`).join(', ');
const HEADING = 'h1, h2, h3, h4, h5, h6, [role="heading"]';

/**
 * Controls and headings inside a live region. A screen reader speaks a region's whole text when it changes, so a
 * button inside is read out as part of the message ("…try again. Reload app") and a heading is said as plain words.
 * The message belongs in the region and its actions and title beside it. An <output> is a status region too.
 */
export function liveRegionContents(scope: ParentNode = document.body) {
  const problems: string[] = [];
  for (const region of scope.querySelectorAll(`${LIVE}, output`)) {
    if (!isExposed(region)) continue;
    for (const inside of region.querySelectorAll(`${CONTROL}, ${HEADING}`)) {
      if (!isExposed(inside)) continue;
      const kind = inside.matches(HEADING) ? 'heading' : 'control';
      problems.push(`${kind} ${describe(inside)} is inside live region ${describe(region)}`);
    }
  }
  return problems;
}

export interface Announcement { region: string; text: string; inserted: boolean }

/**
 * Record what live regions would speak: the new text of a region that was already on the page, and an
 * alert inserted with its text. A status region inserted together with its text is often not spoken at
 * all, so it is recorded with `inserted` set, for the caller to treat as a missed announcement.
 */
export function watchAnnouncements(root: Node = document.body) {
  const known = new WeakSet<Element>();
  const remember = () => { for (const region of (root as ParentNode).querySelectorAll(LIVE)) known.add(region); };
  remember();
  let heard: Announcement[] = [];
  const handle = (records: MutationRecord[]) => {
    const changed = new Set<Element>();
    const inserted = new Set<Element>();
    // A change is spoken only if its region was live when it happened. Walking back from the present, each
    // aria-live change restores the value the earlier records saw.
    const liveThen = new Map<Element, string | null>();
    for (const record of [...records].reverse()) {
      if (record.type === 'attributes') { liveThen.set(record.target as Element, record.oldValue); continue; }
      const target = record.target.nodeType === Node.ELEMENT_NODE ? record.target as Element : record.target.parentElement;
      for (const node of record.addedNodes) {
        if (!(node instanceof Element)) continue;
        for (const region of [node, ...node.querySelectorAll(LIVE)]) if (region.matches(LIVE) && !known.has(region)) inserted.add(region);
      }
      const region = target?.closest(LIVE);
      if (region && politeness(region, liveThen.has(region) ? liveThen.get(region) ?? null : region.getAttribute('aria-live')) !== 'off') changed.add(region);
    }
    for (const region of new Set([...changed, ...inserted])) {
      if (!region.isConnected || (!changed.has(region) && politeness(region) === 'off')) continue;
      // The nearest live ancestor decides, as in browsers; a quiet region inside a polite one is quiet.
      const nearest = region.parentElement?.closest(LIVE);
      if (inserted.has(region) && nearest && known.has(nearest) && politeness(nearest) !== 'off') continue;
      const text = region.textContent?.trim().replace(/\s+/g, ' ') ?? '';
      if (!text) continue;
      const isNew = !known.has(region);
      if (isNew && politeness(region) !== 'assertive' && region.getAttribute('role') !== 'alert') {
        heard.push({ region: describe(region), text, inserted: true });
      } else heard.push({ region: describe(region), text, inserted: false });
    }
    remember();
  };
  const observer = new MutationObserver(handle);
  observer.observe(root, { subtree: true, childList: true, characterData: true, attributeFilter: ['aria-live'], attributeOldValue: true });
  return {
    /** Announcements since the last call, oldest first. */
    take() { handle(observer.takeRecords()); const result = heard; heard = []; return result; },
    stop() { observer.disconnect(); },
  };
}

/** Problems with a batch of announcements from one user action: the same words said by two regions. */
export function doubledAnnouncements(heard: Announcement[]) {
  const spoken = heard.filter(entry => !entry.inserted);
  const problems: string[] = [];
  for (let i = 0; i < spoken.length; i++) for (let j = i + 1; j < spoken.length; j++) {
    if (spoken[i].region !== spoken[j].region && (spoken[i].text.includes(spoken[j].text) || spoken[j].text.includes(spoken[i].text))) {
      problems.push(`"${spoken[j].text}" is said by ${spoken[i].region} and ${spoken[j].region}`);
    }
  }
  return problems;
}
