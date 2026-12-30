import { fireEvent } from '@testing-library/dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createFlow, type CreateFlowOptions, type Edge, type Flow } from '../vanilla/index.ts';

const at = (x: number, y: number, extra: Record<string, unknown> = {}) => ({ pointerId: 1, button: 0, clientX: x, clientY: y, ...extra });
const box = (id: string, x: number, y: number) => ({ id, position: { x, y }, width: 100, height: 40, data: {} });

let flow: Flow;
let host: HTMLElement;
const mount = (options: CreateFlowOptions = {}) => {
  host = document.createElement('div');
  document.body.append(host);
  flow = createFlow(host, {
    nodes: [box('a', 0, 0), box('b', 300, 0), box('c', 0, 300)],
    edges: [
      { id: 'ab', source: 'a', target: 'b' },
      { id: 'ac', source: 'a', target: 'c' },
    ],
    ...options,
  });
  return flow.element;
};
const picked = () => flow.getNodes().filter((n) => n.selected).map((n) => n.id);
const drag = (el: Element, from: [number, number], to: [number, number], extra: Record<string, unknown> = {}) => {
  fireEvent.pointerDown(el, at(...from, extra));
  fireEvent.pointerMove(el, at(...to, extra));
  fireEvent.pointerUp(el, at(...to, extra));
  fireEvent.click(el, at(...to, extra));
};

beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(800);
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(600);
});
afterEach(() => {
  flow.destroy();
  host.remove();
  vi.restoreAllMocks();
});

describe('the selection box, without React', () => {
  it('takes what it holds whole, or — partial — what it touches, with the edges between them', () => {
    const root = mount();
    drag(root, [450, 200], [-10, -10], { shiftKey: true });
    expect(picked()).toEqual(['a', 'b']);
    expect(flow.getEdges().filter((e) => e.selected).map((e) => e.id)).toEqual(['ab']);
    drag(root, [350, 200], [50, 20], { shiftKey: true });
    expect(picked()).toEqual([]);
    flow.update({ selectionMode: 'partial' });
    drag(root, [350, 200], [50, 20], { shiftKey: true });
    expect(picked()).toEqual(['a', 'b']);
  });

  it('adds with ⌘ too, tells when it starts and ends, and is not a click on the pane', () => {
    const calls: string[] = [];
    const root = mount({
      selectionOnDrag: true,
      onSelectionStart: () => calls.push('start'),
      onSelectionEnd: () => calls.push('end'),
      onPaneClick: () => calls.push('pane'),
    });
    drag(root, [150, 100], [-10, -10]);
    drag(root, [150, 250], [-10, 400], { metaKey: true });
    expect(picked()).toEqual(['a', 'c']);
    expect(calls).toEqual(['start', 'end', 'start', 'end']);
    drag(root, [500, 500], [501, 500]); // a press that did not move is one
    expect(calls.at(-1)).toBe('pane');
    expect(picked()).toEqual([]);
  });

  it('pans instead where there is no key for it, or nothing can be selected', () => {
    const root = mount({ selectionKeyCode: null });
    drag(root, [450, 200], [440, 190], { shiftKey: true });
    expect(flow.getViewport()).toMatchObject({ x: -10, y: -10 });
    flow.update({ selectionKeyCode: 'Shift', elementsSelectable: false });
    drag(root, [450, 200], [440, 190], { shiftKey: true });
    expect(flow.getViewport()).toMatchObject({ x: -20, y: -20 });
  });
});

describe('reconnecting, without React', () => {
  const ends = () => [...host.querySelectorAll<HTMLElement>('.react-flow__edgeupdater')].map((e) => `${e.dataset.edge!}:${e.dataset.end!}`);
  const select = (id: string) => flow.setEdges((es: Edge[]) => es.map((e) => ({ ...e, selected: e.id === id })));

  it("shows the ends of a selected edge that can move, and only its own `reconnectable` end", () => {
    mount();
    expect(ends()).toEqual([]);
    select('ab');
    expect(ends()).toEqual(['ab:source', 'ab:target']);
    flow.updateEdge('ab', { reconnectable: 'target' });
    expect(ends()).toEqual(['ab:target']);
    flow.updateEdge('ab', { reconnectable: false });
    expect(ends()).toEqual([]);
    select('ac');
    flow.update({ edgesReconnectable: false });
    expect(ends()).toEqual([]);
  });

  const target = (id: string) => host.querySelector<HTMLElement>(`[data-handletype="target"][data-nodeid="${id}"]`)!;
  const move = (edgeId: string, to: string) => {
    const end = host.querySelector<HTMLElement>(`.react-flow__edgeupdater-target[data-edge="${edgeId}"]`)!;
    document.elementsFromPoint = () => [target(to)];
    document.elementFromPoint = () => target(to);
    fireEvent.pointerDown(end, at(0, 0));
    fireEvent.pointerMove(window, at(50, 300));
    fireEvent.pointerUp(window, at(50, 300));
  };

  it('moves the edge, keeping its id and place; or leaves that to onReconnect', () => {
    mount({ edges: [{ id: 'ab', source: 'a', target: 'b', label: 'kept' }] });
    select('ab');
    move('ab', 'c');
    expect(flow.getEdges()).toMatchObject([{ id: 'ab', source: 'a', target: 'c', label: 'kept' }]);

    const onReconnect = vi.fn();
    const onReconnectEnd = vi.fn();
    flow.update({ onReconnect, onReconnectEnd });
    move('ab', 'b');
    expect(onReconnect).toHaveBeenCalledTimes(1);
    expect(onReconnect.mock.calls[0]![1]).toMatchObject({ source: 'a', target: 'b' });
    expect(onReconnectEnd).toHaveBeenCalledTimes(1);
    expect(flow.getEdges()).toMatchObject([{ target: 'c' }]);
  });
});
