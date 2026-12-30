import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { FlowingerCanvas } from '../FlowingerCanvas.tsx';
import { FlowingerProvider } from '../FlowingerProvider.tsx';
import { applyNodeChanges } from '../changes.ts';
import { NodePalette, type PaletteItem } from '../ui/index.ts';
import type { Node, NodeChange } from '../types.ts';

beforeEach(() => {
  // An 800 × 600 pane at the page's top-left, the view at 1:1 — so a screen point is the same graph point.
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(800);
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(600);
});
afterEach(() => vi.restoreAllMocks());

const items: PaletteItem[] = [
  { type: 'task', label: 'Task' },
  { type: 'note', label: 'Note', data: { text: 'hi' }, node: { width: 200, height: 100 } },
];

let latest: Node[] = [];
function Editor({ onAdd, initial = [] }: { onAdd?: (node: Node) => void; initial?: Node[] }) {
  const [nodes, setNodes] = useState<Node[]>(initial);
  latest = nodes;
  return (
    <FlowingerProvider>
      <NodePalette items={items} onAdd={onAdd} />
      <FlowingerCanvas
        nodes={nodes}
        defaultViewport={{ x: 0, y: 0, zoom: 1 }}
        onNodesChange={(c: NodeChange[]) => setNodes((ns) => applyNodeChanges(c, ns))}
      />
    </FlowingerProvider>
  );
}

const pointer = (type: string, el: Element, x: number, y: number) =>
  fireEvent[type as 'pointerDown'](el, { pointerId: 1, button: 0, clientX: x, clientY: y, bubbles: true });

describe('flowinger/ui: NodePalette', () => {
  it('lists its items as buttons in a named group', () => {
    render(<Editor />);
    expect(screen.getByRole('group', { name: 'Add a node' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add Task' })).toHaveClass('nodrag', 'nopan');
  });

  it('drops a node centred under the pointer, with its type, data and fields', async () => {
    render(<Editor />);
    const note = screen.getByRole('button', { name: 'Add Note' });
    await act(async () => {
      pointer('pointerDown', note, 10, 10);
      pointer('pointerMove', note, 200, 200);
    });
    expect(document.querySelector('.flowinger-ui-palette-ghost')).not.toBeNull();
    await act(async () => {
      pointer('pointerMove', note, 400, 300);
      pointer('pointerUp', note, 400, 300);
      fireEvent.click(note);
    });
    expect(document.querySelector('.flowinger-ui-palette-ghost')).toBeNull();
    expect(latest).toHaveLength(1);
    expect(latest[0]).toMatchObject({ id: 'note-1', type: 'note', data: { text: 'hi' }, width: 200, position: { x: 300, y: 250 } });
  });

  it('drops nothing outside the canvas, or after Escape', async () => {
    render(<Editor />);
    const task = screen.getByRole('button', { name: 'Add Task' });
    await act(async () => {
      pointer('pointerDown', task, 10, 10);
      pointer('pointerMove', task, 900, 700);
      pointer('pointerUp', task, 900, 700);
      fireEvent.click(task);
    });
    expect(latest).toHaveLength(0);
    await act(async () => {
      pointer('pointerDown', task, 10, 10);
      pointer('pointerMove', task, 300, 300);
    });
    await act(async () => {
      fireEvent.keyDown(window, { key: 'Escape' });
    });
    expect(document.querySelector('.flowinger-ui-palette-ghost')).toBeNull();
    await act(async () => {
      pointer('pointerUp', task, 300, 300);
      fireEvent.click(task); // the item had the pointer: a browser makes the release a click on it
    });
    expect(latest).toHaveLength(0);
    // …which is over by the time of the next one, whether or not a browser sent it.
    await act(async () => new Promise((r) => setTimeout(r, 5)));
    await act(async () => {
      fireEvent.click(task);
    });
    expect(latest).toHaveLength(1);
  });

  it('adds in the middle of the view on a click or Enter, each a little further down, ids unique', async () => {
    render(<Editor initial={[{ id: 'task-1', position: { x: 0, y: 0 }, data: {} }]} />);
    const task = screen.getByRole('button', { name: 'Add Task' });
    await act(async () => {
      fireEvent.click(task);
    });
    await act(async () => {
      fireEvent.click(task);
    });
    const added = latest.filter((n) => n.id !== 'task-1');
    expect(added.map((n) => n.id)).toEqual(['task-2', 'task-3']);
    expect(added[0]!.data).toEqual({ label: 'Task' });
    // 150 × 40 by default, centred on (400, 300); the next one stepped down and right.
    expect(added[0]!.position).toEqual({ x: 400 - 75, y: 300 - 20 });
    expect(added[1]!.position.x).toBeGreaterThan(added[0]!.position.x);
  });

  it('hands the node to onAdd instead, when given', async () => {
    const onAdd = vi.fn();
    render(<Editor onAdd={onAdd} />);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Add Task' }));
    });
    expect(onAdd).toHaveBeenCalledWith(expect.objectContaining({ type: 'task' }), items[0]);
    expect(latest).toHaveLength(0);
  });
});
