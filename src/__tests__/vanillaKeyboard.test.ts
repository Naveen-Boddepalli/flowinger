import { fireEvent } from '@testing-library/dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createFlow, type CreateFlowOptions, type Flow, type Node } from '../vanilla/index.ts';

const box = (id: string, x: number, y: number, extra: Partial<Node> = {}): Node => ({
  id,
  position: { x, y },
  width: 100,
  height: 40,
  data: {},
  ...extra,
});

let flow: Flow;
let host: HTMLElement;
const mount = (options: CreateFlowOptions = {}) => {
  host = document.createElement('div');
  document.body.append(host);
  flow = createFlow(host, {
    nodes: [box('a', 0, 0), box('b', 300, 0)],
    edges: [{ id: 'ab', source: 'a', target: 'b' }],
    ...options,
  });
  return flow.element;
};
const nodeEl = (id: string) => host.querySelector<HTMLElement>(`.react-flow__node[data-id="${id}"]`)!;
const edgeEl = (id: string) => host.querySelector<SVGGElement>(`.react-flow__edge[data-id="${id}"]`)!;
const handleEl = (id: string, type: string) => host.querySelector<HTMLElement>(`[data-nodeid="${id}"][data-handletype="${type}"]`)!;
const drawn = () => [...host.querySelectorAll<HTMLElement>('.react-flow__node')].map((e) => e.dataset.id);
const said = () => host.querySelector('[aria-live]')!.textContent;
const key = (el: Element, k: string, more: object = {}) => fireEvent.keyDown(el, { key: k, ...more });

beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(800);
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(600);
});
afterEach(() => {
  flow.destroy();
  host.remove();
  vi.restoreAllMocks();
});

describe('the keyboard, without React', () => {
  it('selects, moves and lets go of a node, and says where it went', () => {
    mount();
    const a = nodeEl('a');
    expect(a).toMatchObject({ tabIndex: 0 });
    expect(a.getAttribute('role')).toBe('group');
    expect(document.getElementById(a.getAttribute('aria-describedby')!)!.textContent).toContain('arrow keys');
    a.focus();
    expect(key(a, 'ArrowRight')).toBe(true); // not selected: the page has the key
    expect(flow.getNode('a')!.position).toEqual({ x: 0, y: 0 });
    expect(key(a, 'Enter')).toBe(false);
    expect(a.getAttribute('aria-current')).toBe('true');
    key(a, 'ArrowRight');
    key(a, 'ArrowDown', { shiftKey: true });
    expect(flow.getNode('a')!.position).toEqual({ x: 5, y: 20 });
    expect(said()).toBe('Moved selected node down. New position, x: 5, y: 20');
    key(a, 'Escape');
    expect(flow.getNode('a')!.selected).toBe(false);
    expect(document.activeElement).toBe(a);
  });

  it('selects an edge, and deletes it, keeping the keys on the canvas', async () => {
    const root = mount();
    const ab = edgeEl('ab');
    expect(ab.getAttribute('aria-label')).toBe('Edge from a to b');
    ab.focus();
    key(ab, ' ');
    expect(ab.getAttribute('aria-pressed')).toBe('true');
    key(ab, 'Delete');
    await vi.waitFor(() => {
      expect(flow.getEdges()).toEqual([]);
    });
    expect(document.activeElement).toBe(root);
  });

  it('connects from handle to handle, which are tab stops while focus is in their node', () => {
    mount({ edges: [] });
    const from = handleEl('a', 'source');
    expect(from.tabIndex).toBe(-1);
    nodeEl('a').focus();
    expect(from.tabIndex).toBe(0);
    from.focus();
    key(from, 'Enter');
    expect(said()).toContain('Connecting from source handle of');
    key(from, 'Escape');
    expect(said()).toBe('Connection cancelled.');
    key(from, 'Enter');
    const to = handleEl('b', 'target');
    to.focus();
    expect(from.tabIndex).toBe(-1);
    key(to, 'Enter');
    expect(flow.getEdges()).toMatchObject([{ source: 'a', target: 'b' }]);
  });

  it('pans and zooms from the canvas itself, and leaves a field in a node its keys', () => {
    const root = mount({ nodeTypes: { default: () => '<input>' } });
    key(root, 'ArrowRight');
    key(root, 'ArrowUp', { shiftKey: true });
    expect(flow.getViewport()).toEqual({ x: -50, y: 200, zoom: 1 });
    key(root, '+');
    expect(flow.getZoom()).toBeGreaterThan(1);
    expect(key(host.querySelector('input')!, 'ArrowRight')).toBe(true);
    expect(key(root, 'ArrowRight', { ctrlKey: true })).toBe(true);
  });

  it('is off with disableKeyboardA11y, and a node or an edge can say so itself', () => {
    mount({ nodes: [box('a', 0, 0, { focusable: false }), box('b', 300, 0)], edgesFocusable: false });
    expect(nodeEl('a').hasAttribute('tabindex')).toBe(false);
    expect(nodeEl('b').tabIndex).toBe(0);
    expect(edgeEl('ab').hasAttribute('tabindex')).toBe(false);
    flow.update({ disableKeyboardA11y: true });
    expect(nodeEl('b').hasAttribute('tabindex')).toBe(false);
    expect(handleEl('b', 'source').hasAttribute('role')).toBe(false);
    key(flow.element, 'ArrowRight');
    expect(flow.getViewport().x).toBe(0);
  });

  it('pans to a node that takes focus out of view', () => {
    mount({ nodes: [box('a', 0, 0), box('b', 5000, 0)] });
    nodeEl('b').focus();
    expect(flow.getViewport()).toEqual({ x: 400 - 5050, y: 300 - 20, zoom: 1 });
  });
});

describe('onlyRenderVisibleElements, without React', () => {
  const row = (n: number) => Array.from({ length: n }, (_, i) => box(`n${String(i)}`, i * 1000, 0));

  it('draws what is in view, in the order of the list, and follows the view', () => {
    mount({ nodes: row(20), edges: [{ id: 'e', source: 'n0', target: 'n1' }, { id: 'f', source: 'n8', target: 'n9' }], onlyRenderVisibleElements: true });
    expect(drawn()).toEqual(['n0']);
    expect(host.querySelectorAll('.react-flow__edge')).toHaveLength(1);
    void flow.setViewport({ x: -9000, y: 0, zoom: 0.5 });
    expect(drawn()).toEqual(['n18', 'n19']);
    void flow.setViewport({ x: -4000, y: 0, zoom: 0.5 });
    expect(drawn()).toEqual(['n8', 'n9']);
    void flow.setViewport({ x: -3700, y: 0, zoom: 0.5 });
    expect(drawn()).toEqual(['n7', 'n8', 'n9']); // back before those still drawn, not after
    flow.update({ onlyRenderVisibleElements: false });
    expect(drawn()).toEqual(row(20).map((n) => n.id));
  });

  it("keeps an edge where it met a node's handle once that node is out of view", () => {
    mount({
      nodes: [box('a', 0, 0), box('b', 700, 0)],
      nodeTypes: {
        default: () => '<i data-handletype="source" data-handlepos="right"></i><i data-handletype="target" data-handlepos="left"></i>',
      },
      onlyRenderVisibleElements: true,
    });
    const path = () => edgeEl('ab').querySelector('.react-flow__edge-path')!.getAttribute('d');
    const before = path();
    void flow.setViewport({ x: 600, y: 0, zoom: 1 });
    expect(drawn()).toEqual(['a']);
    expect(path()).toBe(before);
  });
});
