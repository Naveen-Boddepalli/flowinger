// A workflow builder: the starting point for an automation or AI-agent editor. Drag steps in from the palette,
// connect them, edit the selected one, run it and watch each step's status and output, tidy it up, undo, save.
//
// The parts to read: the palette and the steps (flowinger/ui, ./steps), laying out (flowinger/layout's
// useAutoLayout, run on demand), undo (flowinger/history), and the pretend run (./run) — swap that for real work.
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Background,
  FlowingerProvider,
  MiniMap,
  Panel,
  ReactFlow,
  addEdge,
  useEdgesState,
  useNodesInitialized,
  useNodesState,
  useReactFlow,
  type Connection,
  type Edge,
  type Node,
} from 'flowinger';
import { useUndoRedo } from 'flowinger/history';
import { useAutoLayout } from 'flowinger/layout';
import { DataEdge, NodePalette, NodeSearch, ZoomSlider } from 'flowinger/ui';
import { runWorkflow } from './run';
import { ConditionNodeView, PALETTE, StepNodeView, type StepData, type StepNode } from './steps';

const nodeTypes = { step: StepNodeView, condition: ConditionNodeView };
const edgeTypes = { data: DataEdge };
/**
 * Each edge shows what its source step last produced — except a condition's, whose handles already say which answer
 * the edge is for (its output, the answer it gave, would read wrong on the other branch).
 */
const edgeFor = (sourceHandle: string | null | undefined) =>
  ({
    type: 'data',
    data: sourceHandle === 'true' || sourceHandle === 'false' ? { path: 'smoothstep' } : { key: 'output', path: 'smoothstep' },
  }) as const;
const SAVED = 'flowinger-workflow';

const step = (id: string, type: 'step' | 'condition', data: StepData): StepNode => ({
  id,
  type,
  position: { x: 0, y: 0 },
  data: { ...data, status: 'initial' },
});
const link = (source: string, target: string, sourceHandle = 'out'): Edge => ({
  id: `${source}-${sourceHandle}-${target}`,
  source,
  sourceHandle,
  target,
  targetHandle: 'in',
  ...edgeFor(sourceHandle),
});

// Every node starts at 0, 0: the first layout places them once they have been measured.
const initialNodes: StepNode[] = [
  step('trigger', 'step', { label: 'Every hour', kind: 'trigger', config: '0 * * * *' }),
  step('fetch', 'step', { label: 'Fetch orders', kind: 'http', config: 'GET https://api.example.com/orders' }),
  step('filter', 'step', { label: 'Large orders', kind: 'transform', config: 'rows.filter(r => r.total > 100)' }),
  step('any', 'condition', { label: 'Any found?', kind: 'condition', config: 'rows.length > 0' }),
  step('summary', 'step', { label: 'Summarise', kind: 'prompt', config: 'Summarise these orders for the sales team' }),
  step('post', 'step', { label: 'Post to #sales', kind: 'notify', config: '#sales' }),
  step('log', 'step', { label: 'Log a quiet hour', kind: 'notify', config: '#ops-log' }),
];
const initialEdges: Edge[] = [
  link('trigger', 'fetch'),
  link('fetch', 'filter'),
  link('filter', 'any'),
  link('any', 'summary', 'true'),
  link('summary', 'post'),
  link('any', 'log', 'false'),
];

type RunState = 'idle' | 'running' | 'done' | 'failed' | 'stopped';

function Builder() {
  // The canvas is not generic, so the state holds plain nodes; the step views and the inspector read `StepData`.
  const [nodes, setNodes, onNodesChange] = useNodesState(initialNodes as Node[]);
  const [edges, setEdges, onEdgesChange] = useEdgesState(initialEdges);
  const flow = useReactFlow();
  const { undo, redo, canUndo, canRedo, takeSnapshot } = useUndoRedo({ enableShortcuts: true });
  const { runLayout } = useAutoLayout({ direction: 'LR', enabled: false, nodeSpacing: 30, rankSpacing: 80 });
  const [run, setRun] = useState<RunState>('idle');
  const abort = useRef<AbortController | null>(null);

  // Lay out once, when the steps have been measured; after that only when asked ("Tidy up").
  const initialized = useNodesInitialized();
  const laidOut = useRef(false);
  useEffect(() => {
    if (initialized && !laidOut.current) {
      laidOut.current = true;
      runLayout();
    }
  }, [initialized, runLayout]);

  const update = useCallback(
    (id: string, patch: Partial<StepData>) =>
      setNodes((ns) => ns.map((n) => (n.id === id ? { ...n, data: { ...n.data, ...patch } } : n))),
    [setNodes],
  );
  const reset = useCallback(
    () => setNodes((ns) => ns.map((n) => ({ ...n, data: { ...n.data, status: 'initial', output: undefined } }))),
    [setNodes],
  );

  const start = async () => {
    reset();
    const controller = new AbortController();
    abort.current = controller;
    setRun('running');
    try {
      setRun(await runWorkflow(flow.getNodes() as StepNode[], flow.getEdges(), update, controller.signal));
    } catch {
      setRun('stopped');
    }
  };
  const stop = () => abort.current?.abort();

  const onConnect = (c: Connection) => {
    takeSnapshot();
    setEdges((es) => addEdge({ ...c, ...edgeFor(c.sourceHandle) }, es));
  };

  const save = () => localStorage.setItem(SAVED, JSON.stringify(flow.toObject()));
  const restore = () => {
    const text = localStorage.getItem(SAVED);
    if (!text) return;
    const saved = JSON.parse(text) as ReturnType<typeof flow.toObject>;
    takeSnapshot();
    setNodes(saved.nodes);
    setEdges(saved.edges);
    void flow.setViewport(saved.viewport);
  };

  const selected = nodes.filter((n) => n.selected) as StepNode[];
  const running = run === 'running';

  return (
    <div className="app">
      <aside className="sidebar">
        <h1>Workflow</h1>
        <p className="hint">Drag a step onto the canvas, or click one to add it.</p>
        <NodePalette
          items={PALETTE}
          style={{ border: 0, padding: 0, background: 'transparent' }}
          onAdd={(node) => {
            takeSnapshot();
            flow.addNodes(node);
          }}
        />
      </aside>

      <main className="canvas">
        <ReactFlow
          nodes={nodes}
          edges={edges}
          onNodesChange={onNodesChange}
          onEdgesChange={onEdgesChange}
          onConnect={onConnect}
          onNodeDragStart={() => takeSnapshot()}
          onBeforeDelete={async (elements) => {
            takeSnapshot();
            return elements;
          }}
          nodeTypes={nodeTypes}
          edgeTypes={edgeTypes}
          // A workflow runs wide; React Flow's 0.5 would not fit six steps across a laptop screen.
          minZoom={0.2}
          fitView
        >
          <Background />
          <MiniMap position="bottom-right" />
          <ZoomSlider />
          <NodeSearch />
          <Panel position="top-right" className="toolbar">
            {running ? (
              <button type="button" onClick={stop}>■ Stop</button>
            ) : (
              <button type="button" className="primary" onClick={() => void start()}>▶ Run</button>
            )}
            <button type="button" onClick={reset} disabled={running}>Reset</button>
            <button type="button" onClick={() => { takeSnapshot(); runLayout(); }} disabled={running}>Tidy up</button>
            <button type="button" onClick={undo} disabled={!canUndo || running} aria-label="Undo">↶</button>
            <button type="button" onClick={redo} disabled={!canRedo || running} aria-label="Redo">↷</button>
            <button type="button" onClick={save}>Save</button>
            <button type="button" onClick={restore} disabled={running}>Restore</button>
            <span role="status" className="run-state">
              {run === 'idle' ? '' : run === 'running' ? 'Running…' : run === 'done' ? 'Done' : run === 'failed' ? 'A step failed' : 'Stopped'}
            </span>
          </Panel>
        </ReactFlow>
      </main>

      <aside className="sidebar inspector" aria-label="Selected step">
        {selected.length === 1 ? (
          <Inspector key={selected[0]!.id} node={selected[0]!} onBeforeEdit={takeSnapshot} onChange={update} />
        ) : (
          <p className="hint">{selected.length > 1 ? `${selected.length} steps selected.` : 'Select a step to edit it.'}</p>
        )}
      </aside>
    </div>
  );
}

/** The selected step's settings. A snapshot is taken as a field is entered, so one undo takes back one field's edit. */
function Inspector({
  node,
  onBeforeEdit,
  onChange,
}: {
  node: StepNode;
  onBeforeEdit: () => void;
  onChange: (id: string, patch: Partial<StepData>) => void;
}) {
  const { data } = node;
  return (
    <form className="inspector-form" onSubmit={(e) => e.preventDefault()}>
      <h2>{data.label}</h2>
      <label>
        Name
        <input value={data.label} onFocus={onBeforeEdit} onChange={(e) => onChange(node.id, { label: e.target.value })} />
      </label>
      <label>
        {data.kind === 'condition' ? 'Condition' : data.kind === 'prompt' ? 'Prompt' : 'Settings'}
        <textarea rows={4} value={data.config} onFocus={onBeforeEdit} onChange={(e) => onChange(node.id, { config: e.target.value })} />
      </label>
      <label className="check">
        <input
          type="checkbox"
          checked={data.fails ?? false}
          onChange={(e) => {
            onBeforeEdit();
            onChange(node.id, { fails: e.target.checked });
          }}
        />
        Fail when run
      </label>
      {data.output && (
        <p className="hint">
          Last output: <strong>{data.output}</strong>
        </p>
      )}
    </form>
  );
}

export function App() {
  return (
    <FlowingerProvider>
      <Builder />
    </FlowingerProvider>
  );
}
