// The UI kit, automatic layout and the dev tools on one canvas. `?tool=lasso|draw|erase` starts a drawing tool,
// `?layout` lays out by itself, `?devtools` turns the three tools on. What the graph holds is on `window.graph`.
import { createRoot } from 'react-dom/client';
import { ReactFlow, Panel, useEdgesState, useNodesState, useReactFlow, type Edge, type Node } from '../../src/index.ts';
import {
  ContextMenu,
  Eraser,
  FreehandDraw,
  FreehandNode,
  LassoSelection,
  NodePalette,
  NodeSearch,
  Rulers,
  ZoomSlider,
} from '../../src/ui/index.ts';
import { useAutoLayout } from '../../src/layout/index.ts';
import { DevTools } from '../../src/devtools/index.tsx';

declare global {
  interface Window {
    graph: { nodes: Node[]; edges: Edge[] };
  }
}

const query = new URLSearchParams(location.search);
const tool = query.get('tool');

const box = (id: string, x: number, y: number): Node => ({
  id,
  position: { x, y },
  width: 120,
  height: 50,
  data: { label: `Step ${id}` },
});
const initialNodes = [box('a', 300, 150), box('b', 600, 150), box('c', 300, 400)];
const initialEdges: Edge[] = [
  { id: 'ab', source: 'a', target: 'b' },
  { id: 'ac', source: 'a', target: 'c' },
];
const nodeTypes = { freehand: FreehandNode };

function AutoLayout() {
  const { runLayout } = useAutoLayout({ direction: 'LR' });
  const { fitView } = useReactFlow();
  return (
    <Panel position="top-center">
      <button onClick={runLayout}>Tidy up</button>
      <button onClick={() => void fitView()}>Fit now</button>
    </Panel>
  );
}

function App() {
  const [nodes, , onNodesChange] = useNodesState(initialNodes);
  const [edges, , onEdgesChange] = useEdgesState(initialEdges);
  window.graph = { nodes, edges };
  return (
    <ReactFlow
      nodes={nodes}
      edges={edges}
      onNodesChange={onNodesChange}
      onEdgesChange={onEdgesChange}
      nodeTypes={nodeTypes}
      defaultViewport={{ x: 0, y: 0, zoom: 1 }}
    >
      <Rulers />
      <ContextMenu />
      <ZoomSlider duration={0} position="bottom-right" />
      <NodeSearch position="bottom-left" />
      <Panel position="center-left">
        <NodePalette items={[{ type: 'default', label: 'Task' }]} />
      </Panel>
      {tool === 'lasso' && <LassoSelection />}
      {tool === 'draw' && <FreehandDraw />}
      {tool === 'erase' && <Eraser />}
      {query.has('layout') && <AutoLayout />}
      {query.has('devtools') && <DevTools initial={['viewport', 'nodes', 'changes']} />}
    </ReactFlow>
  );
}

createRoot(document.getElementById('root')!).render(<App />);
