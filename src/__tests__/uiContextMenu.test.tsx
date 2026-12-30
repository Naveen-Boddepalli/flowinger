import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { FlowingerCanvas } from '../FlowingerCanvas.tsx';
import { applyEdgeChanges, applyNodeChanges, useEdgesState, useNodesState } from '../index.ts';
import { ContextMenu, type ContextMenuProps } from '../ui/index.ts';
import type { Edge, Node } from '../types.ts';

beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(800);
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(600);
});
afterEach(() => vi.restoreAllMocks());

const initialNodes: Node[] = [
  { id: 'a', position: { x: 0, y: 0 }, width: 100, height: 40, data: { label: 'A' } },
  { id: 'b', position: { x: 200, y: 0 }, width: 100, height: 40, data: { label: 'B' } },
  { id: 'locked', position: { x: 0, y: 200 }, width: 100, height: 40, data: {}, deletable: false },
];
const initialEdges: Edge[] = [{ id: 'ab', source: 'a', target: 'b' }];

let current: { nodes: Node[]; edges: Edge[] } = { nodes: [], edges: [] };
function Canvas(props: ContextMenuProps & { nodes?: Node[] }) {
  const [nodes, , onNodesChange] = useNodesState(props.nodes ?? initialNodes);
  const [edges, , onEdgesChange] = useEdgesState(initialEdges);
  current = { nodes, edges };
  return (
    <FlowingerCanvas
      nodes={nodes}
      edges={edges}
      onNodesChange={onNodesChange}
      onEdgesChange={onEdgesChange}
      elementsSelectable
      defaultViewport={{ x: 0, y: 0, zoom: 1 }}
    >
      <ContextMenu items={props.items} labels={props.labels} />
    </FlowingerCanvas>
  );
}

const nodeEl = (c: HTMLElement, id: string) => c.querySelector(`.react-flow__node[data-id="${id}"]`)!;
const rightClick = async (el: Element, x = 10, y = 10) => {
  let notPrevented = true;
  await act(async () => {
    notPrevented = fireEvent.contextMenu(el, { clientX: x, clientY: y });
  });
  return !notPrevented; // whether the browser's own menu was kept away
};
const itemNames = () => screen.queryAllByRole('menuitem').map((i) => i.textContent);
const choose = async (name: string) => {
  await act(async () => {
    fireEvent.click(screen.getByRole('menuitem', { name }));
  });
};

describe('flowinger/ui: ContextMenu', () => {
  it("opens a node's menu on it, in place of the browser's, with focus on its first item", async () => {
    const { container } = render(<Canvas />);
    expect(await rightClick(nodeEl(container, 'a'))).toBe(true);
    expect(screen.getByRole('menu', { name: 'Context menu' })).toBeTruthy();
    expect(itemNames()).toEqual(['Duplicate', 'Delete']);
    expect(document.activeElement?.textContent).toBe('Duplicate');
  });

  it('Duplicate copies a node a little down and right, and selects the copy', async () => {
    const { container } = render(<Canvas />);
    await rightClick(nodeEl(container, 'a'));
    await choose('Duplicate');
    const copy = current.nodes.find((n) => n.id === 'a-copy');
    expect(copy?.position).toEqual({ x: 20, y: 20 });
    expect(copy?.data).toEqual({ label: 'A' });
    expect(current.nodes.filter((n) => n.selected).map((n) => n.id)).toEqual(['a-copy']);
    expect(screen.queryByRole('menu')).toBeNull();
  });

  it('Duplicate selects the copies, and only them, however late the app applies the change', async () => {
    let nodes = initialNodes.map((n) => (n.id === 'locked' ? n : { ...n, selected: true }));
    let edges: Edge[] = initialEdges.map((e) => ({ ...e, selected: true }));
    const late: (() => void)[] = [];
    const draw = () => (
      <FlowingerCanvas
        nodes={nodes}
        edges={edges}
        onNodesChange={(c) => void late.push(() => (nodes = applyNodeChanges(c, nodes)))}
        onEdgesChange={(c) => void late.push(() => (edges = applyEdgeChanges(c, edges)))}
        elementsSelectable
        defaultViewport={{ x: 0, y: 0, zoom: 1 }}
      >
        <ContextMenu />
      </FlowingerCanvas>
    );
    const { container, rerender } = render(draw());
    await rightClick(nodeEl(container, 'a'));
    await choose('Duplicate');
    for (const apply of late.splice(0)) apply();
    await act(async () => rerender(draw()));
    expect(nodes.filter((n) => n.selected).map((n) => n.id)).toEqual(['a-copy', 'b-copy']);
    expect(edges.filter((e) => e.selected).map((e) => e.id)).toEqual(['ab-copy']);
  });

  it('acts on the whole selection when the node is part of it, edges among them included', async () => {
    const selected = initialNodes.map((n) => (n.id === 'locked' ? n : { ...n, selected: true }));
    const { container } = render(<Canvas nodes={selected} />);
    await rightClick(nodeEl(container, 'b'));
    await choose('Duplicate');
    expect(current.nodes.map((n) => n.id)).toEqual(['a', 'b', 'locked', 'a-copy', 'b-copy']);
    expect(current.edges.map((e) => [e.id, e.source, e.target])).toContainEqual(['ab-copy', 'a-copy', 'b-copy']);
  });

  it('Delete deletes as the Delete key does, and is off for a node that is not deletable', async () => {
    const { container } = render(<Canvas />);
    await rightClick(nodeEl(container, 'locked'));
    expect(screen.getByRole('menuitem', { name: 'Delete' }).getAttribute('aria-disabled')).toBe('true');
    await act(async () => {
      fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' });
    });
    await rightClick(nodeEl(container, 'a'));
    await choose('Delete');
    expect(current.nodes.map((n) => n.id)).toEqual(['b', 'locked']);
    expect(current.edges).toEqual([]); // a's edge went with it
  });

  it("gives an edge its Delete, and the pane Select all and Fit view", async () => {
    const { container } = render(<Canvas />);
    await rightClick(container.querySelector('[data-testid="rf__edge-ab"] path')!);
    expect(itemNames()).toEqual(['Delete']);
    await choose('Delete');
    expect(current.edges).toEqual([]);
    await rightClick(screen.getByTestId('rf__wrapper'));
    expect(itemNames()).toEqual(['Select all', 'Fit view']);
    await choose('Select all');
    expect(current.nodes.every((n) => n.selected)).toBe(true);
  });

  it('takes items of your own beside the built-in ones, with the target; an empty list leaves the browser its menu', async () => {
    const rename = vi.fn();
    const items: ContextMenuProps['items'] = (target, defaults) =>
      target.type === 'node' ? [{ label: 'Rename', shortcut: 'F2', onSelect: (t) => rename(t) }, 'separator', ...defaults] : [];
    const { container } = render(<Canvas items={items} labels={{ duplicate: 'Dupliquer' }} />);
    await rightClick(nodeEl(container, 'b'));
    expect(itemNames()).toEqual(['RenameF2', 'Dupliquer', 'Delete']);
    expect(screen.getAllByRole('separator')).toHaveLength(2);
    await choose('Rename F2');
    expect(rename).toHaveBeenCalledWith(expect.objectContaining({ type: 'node', node: expect.objectContaining({ id: 'b' }) }));
    expect(await rightClick(screen.getByTestId('rf__wrapper'))).toBe(false);
    expect(screen.queryByRole('menu')).toBeNull();
  });

  it('moves with the arrow keys, wraps, skips what is off, and Escape gives focus back', async () => {
    const { container } = render(<Canvas />);
    const node = nodeEl(container, 'locked') as HTMLElement;
    node.tabIndex = 0;
    node.focus();
    await rightClick(node);
    const menu = screen.getByRole('menu');
    expect(document.activeElement?.textContent).toBe('Duplicate');
    fireEvent.keyDown(menu, { key: 'ArrowDown' }); // Delete is off: back round to Duplicate
    expect(document.activeElement?.textContent).toBe('Duplicate');
    await act(async () => {
      fireEvent.keyDown(menu, { key: 'Escape' });
    });
    expect(screen.queryByRole('menu')).toBeNull();
    expect(document.activeElement).toBe(node);
  });

  it('closes on a press outside it, and on the wheel', async () => {
    const { container } = render(<Canvas />);
    await rightClick(nodeEl(container, 'a'));
    await act(async () => {
      fireEvent.pointerDown(document.body);
    });
    expect(screen.queryByRole('menu')).toBeNull();
    await rightClick(nodeEl(container, 'a'));
    await act(async () => {
      fireEvent.wheel(window);
    });
    expect(screen.queryByRole('menu')).toBeNull();
  });
});
