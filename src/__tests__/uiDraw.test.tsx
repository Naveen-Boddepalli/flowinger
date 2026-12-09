import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render } from '@testing-library/react';
import { FlowingerCanvas } from '../FlowingerCanvas.tsx';
import { useEdgesState, useNodesState } from '../index.ts';
import { Eraser, FreehandDraw, FreehandNode, strokePath, type EraserProps, type FreehandDrawProps } from '../ui/index.ts';
import type { Edge, Node } from '../types.ts';

beforeEach(() => {
  // An 800 × 600 pane at the page's top-left.
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(800);
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(600);
});
afterEach(() => vi.restoreAllMocks());

const box = (id: string, x: number, y: number, extra: Partial<Node> = {}): Node => ({
  id,
  position: { x, y },
  width: 100,
  height: 40,
  data: {},
  ...extra,
});

let current: { nodes: Node[]; edges: Edge[] } = { nodes: [], edges: [] };
function Canvas({ nodes, edges = [], zoom = 1, children }: { nodes: Node[]; edges?: Edge[]; zoom?: number; children: React.ReactNode }) {
  const [ns, , onNodesChange] = useNodesState(nodes);
  const [es, , onEdgesChange] = useEdgesState(edges);
  current = { nodes: ns, edges: es };
  return (
    <FlowingerCanvas
      nodes={ns}
      edges={es}
      nodeTypes={{ freehand: FreehandNode }}
      defaultViewport={{ x: 0, y: 0, zoom }}
      onNodesChange={onNodesChange}
      onEdgesChange={onEdgesChange}
    >
      {children}
    </FlowingerCanvas>
  );
}

/** A pointer drawn through screen points, as a hand would. */
async function stroke(el: Element, points: [number, number][], end: 'up' | 'cancel' = 'up') {
  const at = ([x, y]: [number, number]) => ({ pointerId: 1, button: 0, clientX: x, clientY: y });
  await act(async () => {
    fireEvent.pointerDown(el, at(points[0]!));
    for (const p of points.slice(1)) fireEvent.pointerMove(el, at(p));
    if (end === 'up') fireEvent.pointerUp(el, at(points[points.length - 1]!));
    else fireEvent.pointerCancel(el, at(points[points.length - 1]!));
  });
}

describe('flowinger/ui: strokePath', () => {
  it('curves through the midpoints, and draws a lone point as a dot', () => {
    expect(strokePath([])).toBe('');
    expect(strokePath([[5, 5]])).toBe('M 5 5 l 0.01 0');
    expect(strokePath([[0, 0], [10, 0], [10, 10]])).toBe('M 0 0 Q 10 0 10 5 L 10 10');
  });
});

describe('flowinger/ui: FreehandDraw', () => {
  const draw = (props: FreehandDrawProps = {}, zoom = 1) =>
    render(
      <Canvas nodes={[]} zoom={zoom}>
        <FreehandDraw {...props} />
      </Canvas>,
    );

  it('makes each stroke a node round it, its points its own, at the width it looked', async () => {
    const view = draw({ color: 'tomato', size: 4 }, 2);
    await stroke(view.container.querySelector('.flowinger-ui-draw')!, [[100, 100], [140, 120], [180, 100]]);
    expect(current.nodes).toHaveLength(1);
    const node = current.nodes[0] as Node<{ points: [number, number][]; size: number; color: string; initialSize: object }>;
    expect(node.type).toBe('freehand');
    // At zoom 2 the stroke spans graph x 50..90, y 50..60, and 4 screen pixels are 2 graph units: 1 of padding a side.
    expect(node.position).toEqual({ x: 49, y: 49 });
    expect(node.data.size).toBe(2);
    expect(node.data.color).toBe('tomato');
    expect(node.data.points).toEqual([[1, 1], [21, 11], [41, 1]]);
    expect(node.data.initialSize).toEqual({ width: 42, height: 12 });
    // And the canvas draws it.
    expect(view.container.querySelector('.flowinger-ui-freehand path')?.getAttribute('d')).toMatch(/^M 1 1 Q/);
  });

  it('keeps nothing from a cancelled stroke, hands a kept one to onAdd if given, and is not there inactive', async () => {
    const onAdd = vi.fn();
    const view = draw({ onAdd, getId: () => 'mine' });
    const el = view.container.querySelector('.flowinger-ui-draw')!;
    await stroke(el, [[10, 10], [50, 50]], 'cancel');
    expect(onAdd).not.toHaveBeenCalled();
    await stroke(el, [[10, 10], [50, 50]]);
    expect(onAdd).toHaveBeenCalledWith(expect.objectContaining({ id: 'mine', type: 'freehand' }));
    expect(current.nodes).toHaveLength(0);
    view.unmount();
    expect(draw({ active: false }).container.querySelector('.flowinger-ui-draw')).toBeNull();
  });
});

describe('flowinger/ui: Eraser', () => {
  const nodes = [box('a', 100, 100), box('b', 400, 100), box('c', 100, 400, { deletable: false })];
  const edges: Edge[] = [{ id: 'ab', source: 'a', target: 'b' }];
  const erase = (props: EraserProps = {}) =>
    render(
      <Canvas nodes={nodes} edges={edges}>
        <Eraser {...props} />
      </Canvas>,
    );

  it('deletes what the stroke touched on release — a node, and an edge it crossed — and outlines it on the way', async () => {
    const view = erase();
    const el = view.container.querySelector('.flowinger-ui-eraser')!;
    const at = (x: number, y: number) => ({ pointerId: 1, button: 0, clientX: x, clientY: y });
    await act(async () => {
      fireEvent.pointerDown(el, at(150, 80));
      fireEvent.pointerMove(el, at(150, 130)); // into a
      fireEvent.pointerMove(el, at(300, 130)); // along, between a and b
      fireEvent.pointerMove(el, at(300, 100)); // across the edge a → b, centre to centre at y 120
    });
    expect(view.container.querySelectorAll('.flowinger-ui-eraser-hits rect')).toHaveLength(1);
    expect(view.container.querySelectorAll('.flowinger-ui-eraser-hits polyline')).toHaveLength(1);
    expect(current.nodes).toHaveLength(3); // nothing yet
    await act(async () => {
      fireEvent.pointerUp(el, at(300, 100));
    });
    expect(current.nodes.map((n) => n.id).sort()).toEqual(['b', 'c']);
    expect(current.edges).toEqual([]);
    expect(view.container.querySelector('.flowinger-ui-eraser-hits')).toBeNull();
  });

  it('leaves a node that is not deletable, and erases nothing when cancelled', async () => {
    const view = erase();
    const el = view.container.querySelector('.flowinger-ui-eraser')!;
    await stroke(el, [[50, 420], [250, 420]]); // through c
    expect(current.nodes.map((n) => n.id)).toContain('c');
    await stroke(el, [[150, 80], [150, 130]], 'cancel'); // through a, then let go off the page
    expect(current.nodes.map((n) => n.id)).toContain('a');
  });

  it("takes a node's edges with it, as the Delete key does", async () => {
    const view = erase();
    await stroke(view.container.querySelector('.flowinger-ui-eraser')!, [[450, 110]]); // a tap on b, off the edge
    expect(current.nodes.map((n) => n.id).sort()).toEqual(['a', 'c']);
    expect(current.edges).toEqual([]);
  });

  it('hands what it touched to onErase instead, and a tap takes what is under it', async () => {
    const onErase = vi.fn();
    const view = erase({ onErase });
    await stroke(view.container.querySelector('.flowinger-ui-eraser')!, [[450, 120]]);
    expect(onErase).toHaveBeenCalledWith({ nodes: [expect.objectContaining({ id: 'b' })], edges: [] });
    expect(current.nodes).toHaveLength(3);
  });
});
