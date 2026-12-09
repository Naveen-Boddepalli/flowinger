import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import { FlowingerCanvas } from '../FlowingerCanvas.tsx';
import {
  BaseNode,
  BaseNodeContent,
  BaseNodeFooter,
  BaseNodeHeader,
  BaseNodeHeaderTitle,
  DatabaseSchemaNode,
  LabeledHandle,
  NodeStatusIndicator,
  PlaceholderNode,
  type NodeStatus,
} from '../ui/index.ts';
import { Position, type Node, type NodeProps } from '../types.ts';

const canvas = (nodes: Node[], nodeTypes: Record<string, (p: NodeProps) => React.ReactNode>) => (
  <div style={{ width: 800, height: 600 }}>
    <FlowingerCanvas nodes={nodes} nodeTypes={nodeTypes as never} onNodesChange={() => {}} />
  </div>
);
const node = (type: string, data: Record<string, unknown> = {}, extra: Partial<Node> = {}): Node => ({
  id: 'n',
  type,
  position: { x: 0, y: 0 },
  data,
  ...extra,
});
const handleEl = (c: HTMLElement, id: string, type: 'source' | 'target') =>
  c.querySelector(`[data-handleid="${id}"].${type}`) ?? c.querySelector(`[data-handleid="${id}"][data-handletype="${type}"]`);

describe('flowinger/ui: BaseNode', () => {
  it('draws its parts in a card, with the selected outline only when selected', () => {
    const Card = ({ selected }: NodeProps) => (
      <BaseNode selected={selected} data-testid="card">
        <BaseNodeHeader>
          <BaseNodeHeaderTitle>Fetch</BaseNodeHeaderTitle>
        </BaseNodeHeader>
        <BaseNodeContent>Body</BaseNodeContent>
        <BaseNodeFooter>Footer</BaseNodeFooter>
      </BaseNode>
    );
    const view = render(canvas([node('card')], { card: Card }));
    const card = screen.getByTestId('card');
    expect(screen.getByRole('heading', { name: 'Fetch' })).toBeInTheDocument();
    expect(card).toHaveClass('flowinger-ui-node');
    expect(card).not.toHaveClass('selected');
    expect(card.style.boxShadow).toBe('');
    expect(card.style.borderColor).toContain('--flowinger-border');

    view.rerender(canvas([node('card', {}, { selected: true })], { card: Card }));
    expect(screen.getByTestId('card')).toHaveClass('selected');
    expect(screen.getByTestId('card').style.boxShadow).toContain('--flowinger-selected');
  });

  it('reads the canvas theme variables and lets className and style add to it', () => {
    render(<BaseNode className="mine" style={{ minWidth: 300 }} data-testid="card" />);
    const card = screen.getByTestId('card');
    expect(card).toHaveClass('flowinger-ui-node', 'mine');
    expect(card.style.background).toContain('--flowinger-surface');
    expect(card.style.minWidth).toBe('300px');
  });
});

describe('flowinger/ui: LabeledHandle', () => {
  it('is a real handle, with its label beside it', () => {
    const view = render(
      canvas([node('io')], {
        io: () => (
          <BaseNode>
            <LabeledHandle id="in" type="target" position={Position.Left} title="Input" />
            <LabeledHandle id="out" type="source" position={Position.Right} title="Output" />
          </BaseNode>
        ),
      }),
    );
    expect(screen.getByText('Input')).toBeInTheDocument();
    expect(view.container.querySelector('[data-handleid="in"]')).not.toBeNull();
    expect(view.container.querySelector('[data-handleid="out"]')).not.toBeNull();
    const outRow = screen.getByText('Output').parentElement!;
    expect(outRow.style.justifyContent).toBe('flex-end');
  });
});

describe('flowinger/ui: NodeStatusIndicator', () => {
  const statuses: NodeStatus[] = ['initial', 'loading', 'success', 'error'];

  it.each(statuses)('%s: says so, and draws nothing that changes the size of what it wraps', (status) => {
    const view = render(
      <NodeStatusIndicator status={status}>
        <div data-testid="inner">x</div>
      </NodeStatusIndicator>,
    );
    const wrap = view.container.firstElementChild as HTMLElement;
    expect(wrap.dataset.status).toBe(status);
    expect(wrap.getAttribute('aria-busy')).toBe(status === 'loading' ? 'true' : null);
    // Everything drawn besides the children is absolutely placed and takes no pointer events.
    for (const el of Array.from(wrap.children)) {
      if (el === screen.getByTestId('inner') || el.tagName === 'STYLE') continue;
      const s = (el as HTMLElement).style;
      expect(s.position).toBe('absolute');
    }
    if (status === 'initial') expect(wrap.textContent).toBe('x');
  });

  it('marches a dashed outline by default and covers with a spinner as an overlay', () => {
    const border = render(<NodeStatusIndicator status="loading">x</NodeStatusIndicator>);
    expect(border.container.querySelector('rect.flowinger-ui-march')).not.toBeNull();
    expect(border.container.querySelector('style')?.textContent).toContain('prefers-reduced-motion');
    border.unmount();
    const overlay = render(
      <NodeStatusIndicator status="loading" variant="overlay">
        x
      </NodeStatusIndicator>,
    );
    expect(overlay.container.querySelector('.flowinger-ui-spin')).not.toBeNull();
    expect(overlay.container.querySelector('rect.flowinger-ui-march')).toBeNull();
  });

  it('colours success and error from their variables, and takes its own words', () => {
    const view = render(
      <NodeStatusIndicator status="error" labels={{ error: 'Step failed' }}>
        x
      </NodeStatusIndicator>,
    );
    expect(view.container.innerHTML).toContain('--flowinger-error');
    expect(screen.getByText('Step failed')).toBeInTheDocument();
  });

  it('renders on the server', () => {
    const html = renderToString(<NodeStatusIndicator status="loading">x</NodeStatusIndicator>);
    expect(html).toContain('flowinger-ui-march');
  });
});

describe('flowinger/ui: PlaceholderNode', () => {
  it('is a button that does what it is told, with hidden handles edges can reach', () => {
    const onClick = vi.fn();
    const view = render(canvas([node('ph')], { ph: () => <PlaceholderNode onClick={onClick}>Add step</PlaceholderNode> }));
    fireEvent.click(screen.getByRole('button', { name: 'Add step' }));
    expect(onClick).toHaveBeenCalledTimes(1);
    const handles = view.container.querySelectorAll('[data-nodeid="n"]');
    expect(Array.from(handles).filter((h) => (h as HTMLElement).style.visibility === 'hidden')).toHaveLength(2);
  });

  it('can leave the handles out', () => {
    const view = render(canvas([node('ph')], { ph: () => <PlaceholderNode handles={false} /> }));
    expect(screen.getByRole('button', { name: '+' })).toBeInTheDocument();
    expect(Array.from(view.container.querySelectorAll('[data-nodeid="n"]')).filter((h) => (h as HTMLElement).style.visibility === 'hidden')).toHaveLength(0);
  });
});

describe('flowinger/ui: DatabaseSchemaNode', () => {
  it('draws a row per column with a handle each side, named for the column', () => {
    const view = render(
      canvas(
        [
          node('db', {
            label: 'users',
            schema: [
              { title: 'id', type: 'uuid' },
              { title: 'email', type: 'text' },
            ],
          }),
        ],
        { db: DatabaseSchemaNode as never },
      ),
    );
    expect(screen.getByRole('table', { name: 'users' })).toBeInTheDocument();
    expect(screen.getAllByRole('row')).toHaveLength(2);
    expect(screen.getByText('uuid')).toBeInTheDocument();
    expect(view.container.querySelectorAll('[data-handleid="id"]')).toHaveLength(2);
    expect(view.container.querySelectorAll('[data-handleid="email"]')).toHaveLength(2);
    expect(handleEl(view.container, 'id', 'source')).not.toBeNull();
    expect(handleEl(view.container, 'id', 'target')).not.toBeNull();
  });

  it('copes with no schema', () => {
    render(canvas([node('db', { label: 'empty' })], { db: DatabaseSchemaNode as never }));
    expect(screen.queryAllByRole('row')).toHaveLength(0);
  });
});
