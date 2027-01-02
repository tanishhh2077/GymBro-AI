/** The page's own markup, so a missing element is a mistake worth stopping for. */
export function find<E extends Element = HTMLElement>(selector: string): E {
  const found = document.querySelector<E>(selector);
  if (!found) throw new Error(`The page has no ${selector}.`);
  return found;
}
export const findAll = <E extends Element = HTMLElement>(selector: string) => [...document.querySelectorAll<E>(selector)];
/** Marks one of a row of buttons as chosen; the sliding pill follows. */
export function press(row: HTMLElement, chosen: number) {
  row.style.setProperty('--at', String(chosen));
  row.querySelectorAll('button').forEach((button, i) => button.setAttribute('aria-pressed', String(i === chosen)));
}
/** Fills a row with buttons. A pill row also needs the mark that slides. */
export function choices(row: HTMLElement, names: readonly string[], onChoose: (at: number) => void) {
  row.replaceChildren(...(row.classList.contains('pick') ? [document.createElement('i')] : []), ...names.map((name, at) => {
    const button = document.createElement('button');
    button.type = 'button'; button.textContent = name; button.addEventListener('click', () => onChoose(at));
    return button;
  }));
}
export const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
