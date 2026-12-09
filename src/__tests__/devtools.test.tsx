import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { FlowingerCanvas } from '../FlowingerCanvas.tsx';
import { useNodesState } from '../index.ts';
import { ChangeLogger, DevTools, NodeInspector, ViewportLogger } from '../devtools/index.tsx';
import type { Node } from '../types.ts';

beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(800);
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(600);
});
afterEach(() => vi.restoreAllMocks());

const nodes: Node[] = [
  { id: 'group', type: 'group', position: { x: 100, y: 50 }, width: 300, height: 200, data: {} },
  { id: 'a', position: { x: 20, y: 30 }, parentId: 'group', width: 120, height: 40, data: { label: 'A' }, selected: true },
];

function Canvas({ children }: { children: React.ReactNode }) {
  const [ns, , onNodesChange] = useNodesState(nodes);
  return (
    <FlowingerCanvas nodes={ns} edges={[]} defaultViewport={{ x: 10, y: 20, zoom: 1.5 }} onNodesChange={onNodesChange} elementsSelectable>
      {children}
    </FlowingerCanvas>
  );
}

describe('flowinger/devtools', () => {
  it('ViewportLogger shows the pan and zoom', () => {
    render(<Canvas><ViewportLogger /></Canvas>);
    expect(screen.getByText('x 10 · y 20 · zoom 1.5')).toBeTruthy();
  });

  it('NodeInspector draws a card per node: id, type, positions, size, state, data', () => {
    const { container } = render(<Canvas><NodeInspector /></Canvas>);
    const cards = [...container.querySelectorAll('.flowinger-devtools-node')].map((c) => c.textContent);
    expect(cards).toHaveLength(2);
    expect(cards[0]).toContain('group');
    expect(cards[0]).toContain('300 × 200');
    expect(cards[1]).toContain('a default');
    expect(cards[1]).toContain('x 20 · y 30 (on canvas 120, 80)');
    expect(cards[1]).toContain('in group');
    expect(cards[1]).toContain('selected');
    expect(cards[1]).toContain('{"label":"A"}');
  });

  it('ChangeLogger lists the changes the flow is told of, newest first', async () => {
    const { container } = render(<Canvas><ChangeLogger /></Canvas>);
    expect(screen.getByText('No changes yet')).toBeTruthy();
    // A click on the bare canvas drops the selection: one select change.
    await act(async () => {
      fireEvent.click(screen.getByTestId('rf__wrapper'));
    });
    const lines = [...container.querySelectorAll('.flowinger-devtools-changes li')].map((l) => l.textContent);
    expect(lines[0]).toBe('node select a false');
  });

  it('DevTools turns each tool on and off', async () => {
    const { container } = render(<Canvas><DevTools /></Canvas>);
    expect(container.querySelector('.flowinger-devtools-viewport')).toBeNull();
    const viewport = screen.getByRole('button', { name: 'Viewport' });
    await act(async () => {
      fireEvent.click(viewport);
      fireEvent.click(screen.getByRole('button', { name: 'Nodes' }));
    });
    expect(viewport.getAttribute('aria-pressed')).toBe('true');
    expect(container.querySelector('.flowinger-devtools-viewport')).not.toBeNull();
    expect(container.querySelectorAll('.flowinger-devtools-node')).toHaveLength(2);
    await act(async () => {
      fireEvent.click(viewport);
    });
    expect(container.querySelector('.flowinger-devtools-viewport')).toBeNull();
  });
});
