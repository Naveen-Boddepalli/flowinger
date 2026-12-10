import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render } from '@testing-library/react';
import { FlowingerCanvas } from '../FlowingerCanvas.tsx';
import { Rulers, rulerStep, type RulersProps } from '../ui/index.ts';
import type { Node } from '../types.ts';

beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(800);
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(600);
});
afterEach(() => vi.restoreAllMocks());

const nodes: Node[] = [
  { id: 'a', position: { x: 100, y: 50 }, width: 100, height: 40, data: {}, selected: true },
  { id: 'b', position: { x: 300, y: 200 }, width: 100, height: 40, data: {}, selected: true },
  { id: 'c', position: { x: 600, y: 400 }, width: 100, height: 40, data: {} },
];

const draw = (props: RulersProps = {}, viewport = { x: 0, y: 0, zoom: 1 }) =>
  render(
    <FlowingerCanvas nodes={nodes} defaultViewport={viewport}>
      <Rulers {...props} />
    </FlowingerCanvas>,
  );
const labels = (c: HTMLElement, axis: 'x' | 'y') =>
  [...c.querySelectorAll(`.flowinger-ui-ruler-${axis} text`)].map((t) => t.textContent);

describe('flowinger/ui: Rulers', () => {
  it('spaces labelled ticks 1, 2 or 5 × a power of ten, at least the spacing apart', () => {
    expect(rulerStep(1)).toEqual({ major: 100, minor: 5 });
    expect(rulerStep(2)).toEqual({ major: 50, minor: 5 });
    expect(rulerStep(0.5)).toEqual({ major: 200, minor: 4 });
    expect(rulerStep(1, 100)).toEqual({ major: 100, minor: 5 });
    expect(rulerStep(30).major).toBeCloseTo(2);
    expect(rulerStep(300).major).toBeCloseTo(0.2);
    for (const zoom of [0.1, 0.37, 1, 2.5, 7]) expect(rulerStep(zoom).major * zoom).toBeGreaterThanOrEqual(60 - 1e-9);
  });

  it('labels the graph coordinates in view, and follows the pan and zoom', () => {
    const plain = draw();
    expect(labels(plain.container, 'x')).toEqual(['100', '200', '300', '400', '500', '600', '700', '800']);
    expect(labels(plain.container, 'y')).toEqual(['100', '200', '300', '400', '500', '600']);
    plain.unmount();
    // Panned 250 right and zoomed to 2: the left edge (after the ruler) is graph x -115.
    const moved = draw({}, { x: 250, y: 0, zoom: 2 });
    expect(labels(moved.container, 'x').slice(0, 3)).toEqual(['-100', '-50', '0']);
  });

  it('writes decimals when zoomed far in, or as format says', () => {
    expect(labels(draw({}, { x: 0, y: 0, zoom: 300 }).container, 'x')[0]).toBe('0.2');
    expect(labels(draw({ format: (v) => `${v}px` }).container, 'x')[0]).toBe('100px');
  });

  it("shades the selection's extent on both rulers", () => {
    const { container } = draw({}, { x: 10, y: 20, zoom: 2 });
    const [top, left] = [...container.querySelectorAll('.flowinger-ui-ruler-selection')];
    // a and b span x 100..400 and y 50..240.
    expect([top!.getAttribute('x'), top!.getAttribute('width')]).toEqual(['210', '600']);
    expect([left!.getAttribute('y'), left!.getAttribute('height')]).toEqual(['120', '380']);
    expect(draw({ showSelection: false }).container.querySelector('.flowinger-ui-ruler-selection')).toBeNull();
  });

  it('marks the pointer on both rulers while it is over the canvas', async () => {
    const { container, getByTestId } = draw();
    const wrapper = getByTestId('rf__wrapper');
    await act(async () => {
      fireEvent.pointerMove(wrapper, { clientX: 150, clientY: 90 });
    });
    const marks = [...container.querySelectorAll('.flowinger-ui-ruler-pointer')].map((p) => p.getAttribute('d'));
    expect(marks).toEqual(['M 150 0 V 20', 'M 0 90 H 20']);
    await act(async () => {
      fireEvent.pointerLeave(wrapper);
    });
    expect(container.querySelector('.flowinger-ui-ruler-pointer')).toBeNull();
  });

  it('takes no pointer itself, and is as thick as size', () => {
    const { container } = draw({ size: 28 });
    expect((container.querySelector('.flowinger-ui-rulers') as HTMLElement).style.pointerEvents).toBe('none');
    expect(container.querySelector('.flowinger-ui-ruler-x')?.getAttribute('height')).toBe('28');
    expect(container.querySelector('.flowinger-ui-ruler-y')?.getAttribute('width')).toBe('28');
  });

  it('draws a unit a pixel: no border to take room from the drawing, and no rescaling', () => {
    // A border once shrank the drawing area by a pixel, and the browser scaled the ruler to 95% to fit.
    for (const ruler of draw().container.querySelectorAll<SVGElement>('.flowinger-ui-ruler')) {
      expect(ruler.getAttribute('preserveAspectRatio')).toBe('none');
      expect(ruler.style.border + ruler.style.borderBottom + ruler.style.borderRight).toBe('');
      const [, , w, h] = (ruler.getAttribute('viewBox') ?? '').split(' ');
      expect([w, h]).toEqual([ruler.getAttribute('width'), ruler.getAttribute('height')]);
    }
  });
});
