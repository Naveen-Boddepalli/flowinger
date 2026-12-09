import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render } from '@testing-library/react';
import type { ReactNode } from 'react';
import { resetUpgradeWarnings } from '../devWarnings.ts';
import { FlowingerCanvas, FlowingerProvider, MiniMap, type Node } from '../index.ts';

// What 2.3 says in development about what 3.0 changes — once a page each, as 1.1 did for 2.0.

const nodes: Node[] = [
  { id: 'a', position: { x: 0, y: 0 }, width: 100, height: 40, data: {} },
  { id: 'b', position: { x: 300, y: 100 }, width: 100, height: 40, data: {} },
];
let warn: ReturnType<typeof vi.spyOn>;
const said = (): string[] => warn.mock.calls.map((c: unknown[]) => String(c[0]));
const about = (word: string): string[] => said().filter((s) => s.includes(word));
const GUIDE = 'See "Upgrading to 3.0": https://naveen-boddepalli.github.io/flowinger/docs/upgrading/#upgrading-to-30';

beforeEach(() => {
  resetUpgradeWarnings();
  warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  // jsdom lays nothing out: give the canvas a size, so a press on the overview has a view to move.
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(800);
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(600);
});
afterEach(() => {
  vi.restoreAllMocks();
});

function draw(mini: ReactNode) {
  return render(
    <FlowingerProvider>
      <div style={{ width: 800, height: 600 }}>
        <FlowingerCanvas nodes={nodes} />
      </div>
      {mini}
    </FlowingerProvider>,
  );
}
function overview(container: HTMLElement): SVGSVGElement {
  const el = container.querySelector<SVGSVGElement>('.react-flow__minimap');
  if (!el) throw new Error('no minimap');
  return el;
}
const press = (el: Element, button = 0) => {
  fireEvent.pointerDown(el, { button, pointerId: 1, clientX: 50, clientY: 40 });
  fireEvent.pointerUp(el, { button, pointerId: 1, clientX: 50, clientY: 40 });
};

describe("MiniMap's position", () => {
  it('is said once for a minimap without one, ending with the upgrade guide', () => {
    draw(<MiniMap />);
    draw(<MiniMap />);
    expect(about('bottom right')).toHaveLength(1);
    expect(about('bottom right')[0]).toMatch(/nothing is needed on 2\.x, and on 3\.0 pass position=\{null\}/);
    expect(about('bottom right')[0]?.endsWith(GUIDE)).toBe(true);
  });

  it('is not said for a minimap pinned where it is wanted', () => {
    draw(<MiniMap position="bottom-right" />);
    draw(<MiniMap position="top-left" />);
    expect(about('bottom right')).toEqual([]);
  });
});

describe("MiniMap's pan", () => {
  it('is said once, when a minimap left to pan by default is pressed to pan', () => {
    const { container } = draw(<MiniMap position="top-left" />);
    expect(about('pannable')).toEqual([]); // drawn, not yet pressed
    press(overview(container));
    press(overview(container));
    expect(about('pannable')).toHaveLength(1);
    expect(about('pannable')[0]).toMatch(/Add `pannable`, which 2\.x takes too/);
    expect(about('pannable')[0]?.endsWith(GUIDE)).toBe(true);
  });

  it('is not said where pannable is given, either way, or for a press that is not a pan', () => {
    const given = draw(<MiniMap position="top-left" pannable />);
    press(overview(given.container));
    const off = draw(<MiniMap position="top-left" pannable={false} />);
    press(overview(off.container));
    const plain = draw(<MiniMap position="top-left" />);
    press(overview(plain.container), 2); // a right press does not pan
    expect(about('pannable')).toEqual([]);
  });

  it('still pans as it did', () => {
    const { container } = draw(<MiniMap position="top-left" />);
    const transform = () => container.querySelector<HTMLElement>('.react-flow__viewport')?.style.transform;
    const before = transform();
    press(overview(container));
    expect(transform()).not.toBe(before);
  });
});

describe("MiniMap's zoom step", () => {
  it('is said once for a zoomable minimap without one', () => {
    draw(<MiniMap position="top-left" zoomable />);
    draw(<MiniMap position="top-left" zoomable />);
    expect(about('zoomStep')).toHaveLength(1);
    expect(about('zoomStep')[0]).toMatch(/a tenth as far.*Pass zoomStep=\{10\}/);
    expect(about('zoomStep')[0]?.endsWith(GUIDE)).toBe(true);
  });

  it('is not said where zoomStep is given, or for a minimap that does not zoom', () => {
    draw(<MiniMap position="top-left" zoomable zoomStep={10} />);
    draw(<MiniMap position="top-left" zoomable zoomStep={1} />);
    draw(<MiniMap position="top-left" />);
    draw(<MiniMap position="top-left" zoomable={false} />);
    expect(about('zoomStep')).toEqual([]);
  });
});

describe('a minimap written for both 2.x and 3.0', () => {
  it('is told nothing', () => {
    const { container } = draw(<MiniMap position="bottom-right" pannable zoomable zoomStep={10} />);
    press(overview(container));
    expect(about('Upgrading to 3.0')).toEqual([]);
  });

  it('is told each thing once again after a reset, as on a new page', () => {
    draw(<MiniMap zoomable />);
    resetUpgradeWarnings();
    draw(<MiniMap zoomable />);
    expect(about('Upgrading to 3.0')).toHaveLength(4);
  });
});
