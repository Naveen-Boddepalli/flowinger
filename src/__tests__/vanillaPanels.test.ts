import { fireEvent } from '@testing-library/dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createControls, createFlow, createMiniMap, type CreateFlowOptions, type Flow } from '../vanilla/index.ts';

let flow: Flow;
let host: HTMLElement;
const mount = (options: CreateFlowOptions = {}) => {
  host = document.createElement('div');
  document.body.append(host);
  flow = createFlow(host, {
    nodes: [
      { id: 'a', position: { x: 0, y: 0 }, width: 100, height: 40, data: {} },
      { id: 'b', position: { x: 300, y: 200 }, width: 100, height: 40, data: {}, hidden: true },
    ],
    edges: [],
    ...options,
  });
  return flow;
};
const frame = () => new Promise((r) => requestAnimationFrame(r));
const button = (name: string) => host.querySelector<HTMLButtonElement>(`button[aria-label="${name}"]`)!;

beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(800);
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(600);
});
afterEach(() => {
  flow.destroy();
  host.remove();
  vi.restoreAllMocks();
});

describe('createControls', () => {
  it('has the buttons asked for, in the corner asked for, with their names', () => {
    mount();
    const { element } = createControls(flow, { position: 'top-right', showFitView: false, labels: { zoomIn: 'Closer' } });
    expect([...element.querySelectorAll('button')].map((b) => b.getAttribute('aria-label'))).toEqual([
      'Zoom out',
      'Closer',
      'Toggle interactivity',
    ]);
    expect(element.parentElement?.className).toContain('top-right');
  });

  it('locks dragging, connecting and selecting, over the options, and lets them go', () => {
    mount();
    const changed = vi.fn();
    createControls(flow, { onInteractiveChange: changed });
    const lock = button('Toggle interactivity');
    expect(lock.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(lock);
    expect(lock.getAttribute('aria-pressed')).toBe('true');
    expect(host.querySelectorAll('[data-connectable="true"]')).toHaveLength(0);
    fireEvent.click(host.querySelector('.react-flow__node')!);
    expect(flow.getNode('a')?.selected).not.toBe(true);
    flow.update({ minZoom: 0.1 }); // an option set meanwhile does not unlock it
    expect(host.querySelectorAll('[data-connectable="true"]')).toHaveLength(0);
    fireEvent.click(lock);
    fireEvent.click(host.querySelector('.react-flow__node')!);
    expect(flow.getNode('a')?.selected).toBe(true);
    expect(changed.mock.calls).toEqual([[false], [true]]);
  });
});

describe('createMiniMap', () => {
  it('draws the nodes that show, in their colours, and follows them', async () => {
    mount();
    const { element } = createMiniMap(flow, { nodeColor: (n) => (n.selected ? 'red' : 'blue') });
    const rects = () => [...element.querySelectorAll('.flowinger-minimap-node')];
    expect(rects()).toHaveLength(1);
    expect(rects()[0]!.getAttribute('fill')).toBe('blue');
    flow.updateNode('a', { position: { x: 50, y: 60 }, selected: true });
    flow.updateNode('b', { hidden: false });
    await frame();
    expect(rects().map((r) => [r.getAttribute('x'), r.getAttribute('fill')])).toEqual([['50', 'red'], ['300', 'blue']]);
    flow.setNodes([]);
    await frame();
    expect(rects()).toHaveLength(0);
  });

  it('goes with the canvas, and on its own', () => {
    mount();
    const map = createMiniMap(flow);
    const controls = createControls(flow);
    map.destroy();
    expect(map.element.isConnected).toBe(false);
    expect(controls.element.isConnected).toBe(true);
    flow.destroy();
    expect(controls.element.isConnected).toBe(false);
    expect(() => createMiniMap(flow)).toThrow(/createFlow/);
  });
});
