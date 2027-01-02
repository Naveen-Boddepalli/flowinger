// The canvas without React. `window.flow` is the instance; `window.calls` names the callbacks as they come.
import { createControls, createFlow, createMiniMap, type CreateFlowOptions, type Flow, type Node } from '../../src/vanilla/index.ts';

declare global {
  interface Window {
    flow: Flow;
    calls: string[];
  }
}

const box = (id: string, x: number, y: number): Node => ({
  id,
  position: { x, y },
  width: 120,
  height: 50,
  data: { label: `Step ${id}` },
});

window.calls = [];
const called = (name: string) => () => void window.calls.push(name);
const options: CreateFlowOptions = {
  nodes: [box('a', 300, 100), box('b', 600, 300), box('c', 300, 450)],
  edges: [{ id: 'ab', source: 'a', target: 'b' }],
  background: true,
  onNodeClick: called('nodeClick'),
  onPaneClick: called('paneClick'),
  onNodeDragStop: called('nodeDragStop'),
  onDelete: called('delete'),
};
window.flow = createFlow(document.getElementById('flow')!, options);
if (new URLSearchParams(location.search).has('panels')) {
  createControls(window.flow);
  createMiniMap(window.flow, { pannable: true, zoomable: true });
}
