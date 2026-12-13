import { fireEvent } from '@testing-library/dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createFlow, createHandle, Position, type CreateFlowOptions, type Edge, type Flow, type Node } from '../vanilla/index.ts';

const pointer = (extra: Record<string, number | boolean>) => ({ pointerId: 1, button: 0, isPrimary: true, ...extra });

let flow: Flow | null = null;
let host: HTMLElement | null = null;

function mount(options: CreateFlowOptions = {}): { flow: Flow; host: HTMLElement } {
  host = document.createElement('div');
  document.body.append(host);
  flow = createFlow(host, {
    nodes: [
      { id: 'a', position: { x: 0, y: 0 }, data: { label: 'A' } },
      { id: 'b', position: { x: 300, y: 200 }, data: { label: 'B' } },
    ],
    edges: [{ id: 'a-b', source: 'a', target: 'b' }],
    ...options,
  });
  return { flow, host };
}

/** Where a node is drawn: its transform, read back as numbers (jsdom shortens `translate(0px, 0px)`). */
const at = (el: HTMLElement) => {
  const m = /translate\(([-\d.]+)px(?:,\s*([-\d.]+)px)?\)/.exec(el.style.transform);
  return m ? { x: Number(m[1]), y: Number(m[2] ?? 0) } : null;
};

const nodeEl = (h: HTMLElement, id: string) => {
  const el = h.querySelector<HTMLElement>(`.react-flow__node[data-id="${id}"]`);
  if (!el) throw new Error(`no node ${id}`);
  return el;
};

afterEach(() => {
  flow?.destroy();
  host?.remove();
  flow = null;
  host = null;
});

describe('createFlow', () => {
  it('draws the nodes, their handles and the edges between them, with no React', () => {
    const { host: h } = mount();
    expect(nodeEl(h, 'a').textContent).toContain('A');
    expect(at(nodeEl(h, 'a'))).toEqual({ x: 0, y: 0 });
    expect(at(nodeEl(h, 'b'))).toEqual({ x: 300, y: 200 });
    // The built-in node: a target on top, a source below, registered and connectable.
    expect(nodeEl(h, 'a').querySelectorAll('[data-handletype][data-connectable="true"]')).toHaveLength(2);
    const path = h.querySelector('[data-testid="rf__edge-a-b"] .react-flow__edge-path');
    expect(path?.getAttribute('d')).toMatch(/^M/);
  });

  it('draws a node type from an element or from HTML, and its handles', () => {
    const { host: h } = mount({
      nodes: [
        { id: 'el', type: 'card', position: { x: 0, y: 0 }, data: { title: 'Card' } },
        { id: 'html', type: 'raw', position: { x: 0, y: 100 }, data: {} },
      ],
      edges: [],
      nodeTypes: {
        card: ({ data }) => {
          const el = document.createElement('section');
          el.textContent = String(data.title);
          el.append(createHandle('source', Position.Right, 'out'));
          return el;
        },
        raw: () => '<b>raw</b><i data-handletype="target" data-handlepos="left"></i>',
      },
    });
    expect(nodeEl(h, 'el').querySelector('section')?.textContent).toBe('Card');
    const out = nodeEl(h, 'el').querySelector<HTMLElement>('[data-handleid="out"]');
    expect(out?.dataset.nodeid).toBe('el');
    expect(out?.classList.contains('react-flow__handle-right')).toBe(true);
    expect(nodeEl(h, 'html').querySelector('b')?.textContent).toBe('raw');
    expect(nodeEl(h, 'html').querySelector('[data-handletype="target"]')?.getAttribute('data-nodeid')).toBe('html');
  });

  it('selects a node with a click, adds with ⌘, and a click on the pane lets go', () => {
    const onSelectionChange = vi.fn();
    const { flow: f, host: h } = mount({ onSelectionChange });
    fireEvent.click(nodeEl(h, 'a'));
    expect(f.getNode('a')?.selected).toBe(true);
    expect(nodeEl(h, 'a').classList.contains('selected')).toBe(true);
    fireEvent.click(nodeEl(h, 'b'), { metaKey: true });
    expect(f.getNodes().filter((n) => n.selected).map((n) => n.id)).toEqual(['a', 'b']);
    fireEvent.click(f.element);
    expect(f.getNodes().some((n) => n.selected)).toBe(false);
    expect(onSelectionChange).toHaveBeenCalled();
  });

  it('selects an edge with a click', () => {
    const { flow: f, host: h } = mount();
    const hit = h.querySelector('[data-testid="rf__edge-a-b"] .react-flow__edge-interaction');
    if (!hit) throw new Error('no edge');
    fireEvent.click(hit);
    expect(f.getEdge('a-b')?.selected).toBe(true);
  });

  it('deletes the selection with Backspace, and its edges with it', async () => {
    const onDelete = vi.fn();
    const { flow: f, host: h } = mount({ onDelete });
    fireEvent.click(nodeEl(h, 'a'));
    fireEvent.keyDown(f.element, { key: 'Backspace' });
    await vi.waitFor(() => {
      expect(f.getNodes().map((n) => n.id)).toEqual(['b']);
    });
    expect(f.getEdges()).toEqual([]);
    expect(h.querySelector('.react-flow__node[data-id="a"]')).toBeNull();
    expect(h.querySelector('[data-testid="rf__edge-a-b"]')).toBeNull();
    expect(onDelete).toHaveBeenCalledWith(expect.objectContaining({ nodes: [expect.objectContaining({ id: 'a' })] }));
  });

  it('drags a node, reporting the moves, and the edge follows', () => {
    const onNodesChange = vi.fn();
    const onNodeDragStop = vi.fn();
    const { flow: f, host: h } = mount({ onNodesChange, onNodeDragStop });
    const before = h.querySelector('[data-testid="rf__edge-a-b"] .react-flow__edge-path')?.getAttribute('d');
    fireEvent.pointerDown(nodeEl(h, 'a'), pointer({ clientX: 10, clientY: 10 }));
    fireEvent.pointerMove(window, pointer({ clientX: 60, clientY: 40 }));
    fireEvent.pointerMove(window, pointer({ clientX: 110, clientY: 70 }));
    fireEvent.pointerUp(window, pointer({ clientX: 110, clientY: 70 }));
    expect(f.getNode('a')?.position).toEqual({ x: 100, y: 60 });
    expect(at(nodeEl(h, 'a'))).toEqual({ x: 100, y: 60 });
    expect(onNodesChange).toHaveBeenCalledWith(
      expect.arrayContaining([expect.objectContaining({ type: 'position', id: 'a' })]),
      expect.any(Array),
    );
    expect(onNodeDragStop).toHaveBeenCalledTimes(1);
    expect(h.querySelector('[data-testid="rf__edge-a-b"] .react-flow__edge-path')?.getAttribute('d')).not.toBe(before);
  });

  it('connects two handles, adding the edge itself unless onConnect is given', () => {
    const { flow: f, host: h } = mount({ edges: [] });
    const from = nodeEl(h, 'a').querySelector<HTMLElement>('[data-handletype="source"]');
    const to = nodeEl(h, 'b').querySelector<HTMLElement>('[data-handletype="target"]');
    if (!from || !to) throw new Error('no handles');
    Object.defineProperty(document, 'elementFromPoint', { configurable: true, value: () => to });
    try {
      fireEvent.pointerDown(from, pointer({ clientX: 75, clientY: 40 }));
      fireEvent.pointerMove(window, pointer({ clientX: 200, clientY: 120 }));
      expect(h.querySelector<SVGPathElement>('.flowinger-connection-line')?.style.display).toBe('');
      fireEvent.pointerUp(window, pointer({ clientX: 375, clientY: 200 }));
    } finally {
      Reflect.deleteProperty(document, 'elementFromPoint');
    }
    expect(f.getEdges()).toEqual([expect.objectContaining({ source: 'a', target: 'b' })]);
    expect(h.querySelector<SVGPathElement>('.flowinger-connection-line')?.style.display).toBe('none');
  });

  it('pans with a drag on the pane and zooms with the wheel', () => {
    const onMoveEnd = vi.fn();
    const { flow: f } = mount({ onMoveEnd });
    fireEvent.pointerDown(f.element, pointer({ clientX: 100, clientY: 100 }));
    fireEvent.pointerMove(f.element, pointer({ clientX: 150, clientY: 130 }));
    fireEvent.pointerUp(f.element, pointer({ clientX: 150, clientY: 130 }));
    expect(f.getViewport()).toEqual({ x: 50, y: 30, zoom: 1 });
    expect(onMoveEnd).toHaveBeenCalled();
    fireEvent.wheel(f.element, { deltaY: -100, clientX: 0, clientY: 0 });
    expect(f.getViewport().zoom).toBeGreaterThan(1);
  });

  it('replaces its lists with update, and draws the new nodes', () => {
    const { flow: f, host: h } = mount();
    f.update({ nodes: [{ id: 'c', position: { x: 5, y: 5 }, data: { label: 'C' } }], edges: [] as Edge[] });
    expect(h.querySelectorAll('.react-flow__node')).toHaveLength(1);
    expect(nodeEl(h, 'c').textContent).toContain('C');
    f.setNodes((nodes: Node[]) => [...nodes, { id: 'd', position: { x: 0, y: 0 }, data: {} }]);
    expect(h.querySelectorAll('.react-flow__node')).toHaveLength(2);
  });

  it('draws a node again when its data changes, not when it only moves', () => {
    const render = vi.fn(({ data }: { data: Record<string, unknown> }) => String(data.text));
    const { flow: f, host: h } = mount({
      nodes: [{ id: 'n', type: 't', position: { x: 0, y: 0 }, data: { text: 'one' } }],
      edges: [],
      nodeTypes: { t: render },
    });
    expect(render).toHaveBeenCalledTimes(1);
    f.updateNode('n', { position: { x: 40, y: 0 } });
    expect(render).toHaveBeenCalledTimes(1);
    expect(at(nodeEl(h, 'n'))).toEqual({ x: 40, y: 0 });
    f.updateNodeData('n', { text: 'two' });
    expect(render).toHaveBeenCalledTimes(2);
    expect(nodeEl(h, 'n').textContent).toBe('two');
  });

  it('lets go of everything on destroy', () => {
    const { flow: f, host: h } = mount();
    f.destroy();
    expect(h.children).toHaveLength(0);
    flow = null;
  });
});
