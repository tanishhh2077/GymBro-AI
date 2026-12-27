import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BodyEntry } from '@/types/body';
import { BodyTrendChart } from './BodyTrendChart';

vi.setConfig({ testTimeout: 30_000 });
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('BodyTrendChart', () => {
  let root: Root;
  let container: HTMLDivElement;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
  });

  // The y-axis labels are the absolutely positioned spans beside the drawing.
  function axisLabels() {
    return [...container.querySelectorAll<HTMLElement>('span[style*="top"]')].map(span => span.textContent);
  }

  function plotted() {
    const path = container.querySelector('svg path')?.getAttribute('d');
    const polyline = container.querySelector('polyline')?.getAttribute('points');
    if (path) {
      const [, x, y] = /^M (\S+) (\S+)/.exec(path)!;
      return [{ x: Number(x), y: Number(y) }];
    }
    return (polyline ?? '').split(' ').map(pair => {
      const [x, y] = pair.split(',').map(Number);
      return { x, y };
    });
  }

  function gridlines() {
    return [...container.querySelectorAll('svg line')].map(line => Number(line.getAttribute('y1')));
  }

  function svgAttributes() {
    return [...container.querySelectorAll('svg, svg *')].flatMap(element => [...element.attributes].map(a => a.value)).join(' ');
  }

  it('renders an empty state in sentence case when no entries exist', async () => {
    await act(async () => {
      root.render(<BodyTrendChart entries={[]} />);
    });

    expect(container.textContent).toContain('No body weight entries yet.');
  });

  it('names an empty measurement period in lower case mid-sentence', async () => {
    await act(async () => {
      root.render(<BodyTrendChart entries={[]} initialKey="leftArm" initialPeriod="month" />);
    });

    expect(container.textContent).toContain('No left arm entries in this period.');
  });

  it('titles the chart as a section under the screen title', async () => {
    await act(async () => {
      root.render(<BodyTrendChart entries={[]} />);
    });

    expect(container.querySelector('h2')?.textContent).toBe('Body weight trend');
    expect(container.querySelector('h3')).toBeNull();
  });

  it('places one entry on the middle line with its exact value as the only axis label', async () => {
    await act(async () => {
      root.render(<BodyTrendChart entries={[{ id: 'b1', date: 1_700_000_000_000, weight: 180.4, unit: 'lb' }]} />);
    });

    expect(axisLabels()).toEqual(['180.4']);
    expect(plotted()).toEqual([{ x: 50, y: 50 }]);
    expect(gridlines()).toEqual([50]);
    expect(svgAttributes()).not.toMatch(/NaN|Infinity/);
    const description = container.querySelector('desc')?.textContent;
    expect(description).toContain('1 entry of 180.4 lb.');
    expect(description).not.toContain('1 entries');
    expect(container.textContent).not.toContain('1 entries');
  });

  it('draws equal values as a flat line on the middle line with one axis label', async () => {
    const entries: BodyEntry[] = [
      { id: 'b1', date: 1_700_000_000_000, weight: 80, unit: 'kg' },
      { id: 'b2', date: 1_700_100_000_000, weight: 80, unit: 'kg' },
      { id: 'b3', date: 1_700_200_000_000, weight: 80, unit: 'kg' },
    ];

    await act(async () => {
      root.render(<BodyTrendChart entries={entries} />);
    });

    expect(axisLabels()).toEqual(['80']);
    expect(plotted()).toEqual([{ x: 4, y: 50 }, { x: 50, y: 50 }, { x: 96, y: 50 }]);
    expect(gridlines()).toEqual([50]);
    expect(svgAttributes()).not.toMatch(/NaN|Infinity/);
    expect(container.querySelector('desc')?.textContent).toContain('3 entries in date order, all 80 kg.');
  });

  it('labels close values with enough decimals to tell the ticks apart without rounding them', async () => {
    const entries: BodyEntry[] = [
      { id: 'b1', date: 1_700_000_000_000, weight: 180.41, unit: 'lb' },
      { id: 'b2', date: 1_700_100_000_000, weight: 180.44, unit: 'lb' },
    ];

    await act(async () => {
      root.render(<BodyTrendChart entries={entries} />);
    });

    expect(axisLabels()).toEqual(['180.44', '180.425', '180.41']);
    expect(plotted()).toEqual([{ x: 4, y: 96 }, { x: 96, y: 4 }]);
  });

  it('labels values with more than 19 decimals exactly instead of rounding them to 0', async () => {
    await act(async () => {
      root.render(<BodyTrendChart entries={[{ id: 'b1', date: 1_700_000_000_000, weight: 1e-20, unit: 'kg' }]} />);
    });
    expect(axisLabels()).toEqual(['0.00000000000000000001']);
    expect(container.querySelector('desc')?.textContent).toContain('1 entry of 0.00000000000000000001 kg.');

    // Not only tiny values: 20 decimals starting at the fifth place were rounded to 19.
    await act(async () => {
      root.render(<BodyTrendChart entries={[{ id: 'b1', date: 1_700_000_000_000, weight: 0.00001234567890123456, unit: 'kg' }]} />);
    });
    expect(axisLabels()).toEqual(['0.00001234567890123456']);
  });

  // Written out in full, a 1e-100 kg label pushed the Body log 1196 px past a 360 px screen and left no room for the plot.
  it('keeps scientific notation past 20 decimals, as the entry list writes such a value', async () => {
    const entries: BodyEntry[] = [
      { id: 'b1', date: 1_700_000_000_000, weight: 1e-25, unit: 'kg' },
      { id: 'b2', date: 1_700_100_000_000, weight: 3e-25, unit: 'kg' },
    ];
    await act(async () => {
      root.render(<BodyTrendChart entries={entries} />);
    });
    expect(axisLabels()).toEqual(['3E-25', '2E-25', '1E-25']);
    expect(container.querySelector('desc')?.textContent).toContain('2 entries in date order, from 1E-25 to 3E-25 kg.');

    await act(async () => {
      root.render(<BodyTrendChart entries={[...entries.slice(0, 1), { id: 'b2', date: 1_700_100_000_000, weight: 1000, unit: 'kg' }]} />);
    });
    // The middle needs no more decimals than 1,000 does, so it stays in ordinary notation.
    expect(axisLabels()).toEqual(['1,000', '500', '1E-25']);
    expect([...container.querySelectorAll('tbody td:last-child')].map(cell => cell.textContent)).toEqual(['1E-25 kg', '1,000 kg']);
  });

  it('sizes the label column to its widest exact tick instead of a fixed width', async () => {
    const entries: BodyEntry[] = [
      { id: 'b1', date: 1_700_000_000_000, weight: 123.456789, unit: 'kg' },
      { id: 'b2', date: 1_700_100_000_000, weight: 987.654321, unit: 'kg' },
    ];

    await act(async () => {
      root.render(<BodyTrendChart entries={entries} />);
    });

    const column = container.querySelector<HTMLElement>('[aria-hidden="true"].relative')!;
    // jsdom has no layout, so this checks the structure the browser sizes from: a fixed width let "987.654321" spill
    // past the column's left edge, while in-flow copies of every label make the column at least that wide.
    expect(column.className).not.toMatch(/(^|\s)w-/);
    const sizer = column.querySelector<HTMLElement>(':scope > div')!;
    expect(sizer.className).toContain('invisible');
    expect([...sizer.children].map(line => line.textContent)).toEqual(['987.654321', '555.555555', '123.456789']);
    expect(axisLabels()).toEqual(['987.654321', '555.555555', '123.456789']);
  });

  it('lets the two dates wrap when a wide value axis leaves the plot narrow', async () => {
    const entries: BodyEntry[] = [
      { id: 'b1', date: 1_700_000_000_000, weight: 1000, unit: 'kg' },
      { id: 'b2', date: 1_700_100_000_000, weight: 1e-20, unit: 'kg' },
    ];

    await act(async () => {
      root.render(<BodyTrendChart entries={entries} />);
    });

    // jsdom has no layout: at 360 px with Larger text the "0.00000000000000000001" axis left the plot narrower than its
    // two dates, and the newest date ran 13 px past the screen. It now wraps to its own line and stays on the right.
    const dates = [...container.querySelectorAll<HTMLElement>('[aria-hidden="true"]')].find(row => row.className.includes('mt-2'))!;
    expect(dates.className).toContain('flex-wrap');
    expect(dates.lastElementChild!.className).toContain('ml-auto');
  });

  it('says its points are evenly spaced, so a long gap between dates is not drawn as one', async () => {
    const day = 86_400_000;
    const entries: BodyEntry[] = [
      { id: 'b1', date: 1_700_000_000_000, weight: 180, unit: 'lb' },
      { id: 'b2', date: 1_700_000_000_000 + day, weight: 181, unit: 'lb' },
      { id: 'b3', date: 1_700_000_000_000 + 300 * day, weight: 170, unit: 'lb' },
    ];
    await act(async () => { root.render(<BodyTrendChart entries={entries} />); });
    // One day, then ten months, at equal steps across the plot.
    expect(plotted().map(point => point.x)).toEqual([4, 50, 96]);
    expect(container.textContent).toContain('Body weight (lb) across 3 entries, oldest to newest. Points are evenly spaced, so gaps between dates do not show.');
  });

  it('spans a varied series from its lowest to its highest logged value', async () => {
    const entries: BodyEntry[] = [
      { id: 'b1', date: 1_700_000_000_000, weight: 180, unit: 'lb' },
      { id: 'b2', date: 1_700_100_000_000, weight: 182, unit: 'lb' },
      { id: 'b3', date: 1_700_200_000_000, weight: 179, unit: 'lb' },
    ];

    await act(async () => {
      root.render(<BodyTrendChart entries={entries} />);
    });

    expect(axisLabels()).toEqual(['182', '180.5', '179']);
    const points = plotted();
    expect(points.map(point => point.y)).toEqual([96 - 92 / 3, 4, 96].map(y => Number(y.toFixed(3))));
    expect(gridlines()).toEqual([4, 50, 96]);
    expect(svgAttributes()).not.toMatch(/NaN|Infinity/);
    expect(container.querySelector('desc')?.textContent).toContain('3 entries in date order, from 179 to 182 lb.');
  });

  it('renders single-entry chart correctly with point path', async () => {
    const entries: BodyEntry[] = [
      { id: 'b1', date: 1_700_000_000_000, weight: 180, unit: 'lb' },
    ];

    await act(async () => {
      root.render(<BodyTrendChart entries={entries} />);
    });

    const path = container.querySelector('svg path');
    expect(path).toBeTruthy();
    expect(container.textContent).toContain('180 lb');
  });

  it('renders SVG chart and accessible table for weight entries', async () => {
    const entries: BodyEntry[] = [
      { id: 'b1', date: 1_700_000_000_000, weight: 180, unit: 'lb' },
      { id: 'b2', date: 1_700_100_000_000, weight: 182, unit: 'lb' },
      { id: 'b3', date: 1_700_200_000_000, weight: 179, unit: 'lb' },
    ];

    await act(async () => {
      root.render(<BodyTrendChart entries={entries} />);
    });

    const svg = container.querySelector('svg[role="img"]');
    expect(svg).toBeTruthy();
    expect(svg?.getAttribute('aria-labelledby')).toBeTruthy();
    expect(svg?.getAttribute('aria-describedby')).toBeTruthy();

    const polyline = container.querySelector('polyline');
    expect(polyline).toBeTruthy();

    // Accessible table
    const table = container.querySelector('table');
    expect(table).toBeTruthy();
    expect(table?.textContent).toContain('180 lb');
    expect(table?.textContent).toContain('182 lb');
    expect(table?.textContent).toContain('179 lb');
  });

  it('reads each value in the hidden table as the axis writes it, with every logged digit', async () => {
    const entries: BodyEntry[] = [
      { id: 'b1', date: 1_700_000_000_000, weight: 1000, unit: 'kg' },
      { id: 'b2', date: 1_700_100_000_000, weight: 2.000000000005, unit: 'kg' },
      { id: 'b3', date: 1_700_200_000_000, weight: 1e-10, unit: 'kg' },
    ];

    await act(async () => {
      root.render(<BodyTrendChart entries={entries} />);
    });

    expect(axisLabels()).toEqual(['1,000', '500.00000000005', '0.0000000001']);
    // The middle entry has more decimals than either end of the axis, so it needs its own exact text.
    expect([...container.querySelectorAll('tbody td:last-child')].map(cell => cell.textContent))
      .toEqual(['1,000 kg', '2.000000000005 kg', '0.0000000001 kg']);
  });

  it('shows excluded notice when entries exist in a different unit and allows unit switching', async () => {
    const entries: BodyEntry[] = [
      { id: 'b1', date: 1_700_000_000_000, weight: 180, unit: 'lb' },
      { id: 'b2', date: 1_700_100_000_000, weight: 80, unit: 'kg' },
    ];

    await act(async () => {
      root.render(<BodyTrendChart entries={entries} />);
    });

    // bodyTrend defaults to the unit of latest in-range entry (kg in this case)
    expect(container.textContent).toMatch(/excluded \(different unit\)/i);

    // Both lb and kg buttons should be present
    const lbBtn = [...container.querySelectorAll('button')].find(b => b.textContent?.trim() === 'lb');
    expect(lbBtn).toBeTruthy();

    await act(async () => {
      lbBtn?.click();
    });

    const table = container.querySelector('table');
    expect(table?.textContent).toContain('180 lb');
    expect(container.textContent).toMatch(/excluded \(different unit\)/i);
  });

  it('charts the unit that has entries when a shorter period leaves none in the chosen unit', async () => {
    const day = 86_400_000;
    const entries: BodyEntry[] = [
      { id: 'b1', date: Date.now() - 200 * day, weight: 80, unit: 'kg' },
      { id: 'b2', date: Date.now() - 100 * day, weight: 81.5, unit: 'kg' },
      { id: 'b3', date: Date.now() - 5 * day, weight: 180, unit: 'lb' },
      { id: 'b4', date: Date.now() - 2 * day, weight: 181, unit: 'lb' },
    ];
    await act(async () => { root.render(<BodyTrendChart entries={entries} />); });
    const kg = [...container.querySelectorAll('button')].find(button => button.textContent === 'kg')!;
    await act(async () => { kg.click(); });
    expect(container.querySelector('table')?.textContent).toContain('81.5 kg');

    const period = container.querySelector<HTMLSelectElement>('select[id$="-period"]')!;
    await act(async () => {
      period.value = 'month';
      period.dispatchEvent(new Event('change', { bubbles: true }));
    });
    // Only lb entries are in range and the unit buttons need two units, so a kg-only view could not be left.
    expect(container.textContent).not.toMatch(/No body weight entries/);
    expect(container.querySelector('table')?.textContent).toContain('181 lb');
    expect(container.textContent).not.toMatch(/excluded/);

    // The choice is kept for when a period has kg entries again.
    await act(async () => {
      period.value = 'all';
      period.dispatchEvent(new Event('change', { bubbles: true }));
    });
    expect(container.querySelector('table')?.textContent).toContain('81.5 kg');
  });

  it('allows switching trend key to measurements such as waist', async () => {
    const entries: BodyEntry[] = [
      { id: 'b1', date: 1_700_000_000_000, measurements: { waist: 32 }, lengthUnit: 'in' },
      { id: 'b2', date: 1_700_100_000_000, measurements: { waist: 31.5 }, lengthUnit: 'in' },
    ];

    await act(async () => {
      root.render(<BodyTrendChart entries={entries} initialKey="waist" />);
    });

    const table = container.querySelector('table');
    expect(table?.textContent).toContain('32 in');
    expect(table?.textContent).toContain('31.5 in');
  });
});
