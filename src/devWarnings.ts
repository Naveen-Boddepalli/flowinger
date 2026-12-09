import type { Feature } from './features.ts';
import type { FlowingerProps } from './types.ts';

/** The props only a feature acts on — given without it, they would be ignored without a word. */
const ONLY_WITH: Record<string, readonly (keyof FlowingerProps)[]> = {
  drag: [
    'nodesDraggable',
    'selectNodesOnDrag',
    'nodeClickDistance',
    'onNodeDragStart',
    'onNodeDrag',
    'onNodeDragStop',
    'autoPanOnNodeDrag',
    'nodeExtent',
    'snapToGrid',
    'snapGrid',
    'nodeDragThreshold',
  ],
  autoPan: ['autoPanSpeed'],
  zoomKey: ['zoomActivationKeyCode'],
  a11y: ['nodesFocusable', 'disableKeyboardA11y', 'ariaLabelConfig', 'autoPanOnNodeFocus'],
  debug: ['debug'],
  stacking: ['elevateNodesOnSelect', 'elevateEdgesOnSelect', 'zIndexMode'],
  colorMode: ['colorMode', 'forceColorMode'],
  selectionRect: ['onSelectionDragStart', 'onSelectionDrag', 'onSelectionDragStop', 'onSelectionContextMenu'],
  panKey: ['panActivationKeyCode'],
  connect: [
    'nodesConnectable',
    'onConnect',
    'onConnectStart',
    'onConnectEnd',
    'isValidConnection',
    'connectionMode',
    'connectionLineType',
    'connectionLineStyle',
    'connectionLineComponent',
    'autoPanOnConnect',
    'connectOnClick',
    'connectionDragThreshold',
    'connectionRadius',
    'onClickConnectStart',
    'onClickConnectEnd',
    'connectionLineContainerStyle',
  ],
  reconnect: ['onReconnect', 'onReconnectStart', 'onReconnectEnd', 'edgesReconnectable', 'reconnectRadius'],
  boxSelect: ['selectionOnDrag', 'selectionMode', 'onSelectionStart', 'onSelectionEnd', 'selectionKeyCode', 'autoPanOnSelection'],
  delete: ['deleteKeyCode', 'onBeforeDelete', 'onNodesDelete', 'onEdgesDelete', 'onDelete'],
  culling: ['onlyRenderVisibleElements'],
  selection: ['elementsSelectable', 'edgesFocusable', 'multiSelectionKeyCode'],
  events: [
    'onNodeDoubleClick',
    'onNodeContextMenu',
    'onNodeMouseEnter',
    'onNodeMouseMove',
    'onNodeMouseLeave',
    'onEdgeDoubleClick',
    'onEdgeContextMenu',
    'onEdgeMouseEnter',
    'onEdgeMouseMove',
    'onEdgeMouseLeave',
    'onPaneContextMenu',
    'onPaneMouseEnter',
    'onPaneMouseMove',
    'onPaneMouseLeave',
    'onPaneScroll',
  ],
};

/**
 * Props that are in React Flow's API, so code written for it compiles, but that nothing here reads. Each
 * is `@unimplemented` in `types.ts` (a test keeps the two lists the same). The values are the ones that ask
 * for what the canvas does anyway — React Flow's own default, mostly — and are not worth a warning.
 *
 * There are none: every prop in React Flow's `ReactFlow` does something here. This is where a name goes that
 * is added before it works — a name that compiles and does nothing is worse than a missing one.
 */
export const NOT_IMPLEMENTED: { readonly [K in keyof FlowingerProps]?: readonly unknown[] } = {
};

/**
 * Says so, once, when a canvas is given a prop that belongs to a feature it does not have. Development
 * only — see the caller. `features` is the resolved list: what a feature needs counts as given.
 */
export function warnAboutIgnoredProps(props: FlowingerProps, features: readonly Feature[]): void {
  const have = new Set(features.map((f) => f.name));
  for (const feature of Object.keys(ONLY_WITH)) {
    if (have.has(feature)) continue;
    const given = (ONLY_WITH[feature] ?? []).filter((name) => {
      const value = props[name];
      return value !== undefined && value !== null && value !== false;
    });
    if (given.length === 0) continue;
    console.warn(
      `flowinger: ${given.join(', ')} ${given.length === 1 ? 'does' : 'do'} nothing without the "${feature}" ` +
        `feature — pass ${feature}Feature in \`features\`, or use <FlowingerCanvas>, which has them all.`,
    );
  }
  const accepted = (Object.keys(NOT_IMPLEMENTED) as (keyof FlowingerProps)[]).filter((name) => {
    const value = props[name];
    return value !== undefined && !NOT_IMPLEMENTED[name]?.includes(value);
  });
  if (accepted.length > 0) {
    accepted.sort();
    console.warn(
      `flowinger: ${accepted.join(', ')} ${accepted.length === 1 ? 'is' : 'are'} accepted so React Flow code ` +
        `compiles, but ${accepted.length === 1 ? 'does' : 'do'} nothing here — see "Accepted, not implemented" ` +
        'in docs/react-flow-coverage.md.',
    );
  }
  if (props.viewport !== undefined && props.onViewportChange === undefined) {
    console.warn(
      'flowinger: `viewport` is given without `onViewportChange`, so the view is yours to move and nothing ' +
        'will pan or zoom it — set `viewport` from what `onViewportChange` reports, or use `defaultViewport`.',
    );
  }
  if (
    (props.nodes === undefined && props.defaultNodes !== undefined) ||
    (props.edges === undefined && props.defaultEdges !== undefined)
  ) {
    console.warn(
      'flowinger: defaultNodes and defaultEdges need <FlowingerCanvas>, which can own the graph — ' +
        '<FlowingerCore> shows the `nodes` it is given.',
    );
  }
}

// What 3.0 changes, said in development — once a page each — by the release before it, as 1.1 did for 2.0 and as
// the stability page promises. The callers check `process.env.NODE_ENV`, so a production build drops these and the
// strings with them.
const UPGRADING_TO_3 = 'https://naveen-boddepalli.github.io/flowinger/docs/upgrading/#upgrading-to-30';
const told = new Set<string>();
function tellOnce(key: string, message: string): void {
  if (told.has(key)) return;
  told.add(key);
  console.warn(`flowinger: ${message} See "Upgrading to 3.0": ${UPGRADING_TO_3}`);
}

/** For tests: forget which of the 3.0 warnings were given. */
export function resetUpgradeWarnings(): void {
  told.clear();
}

/** A `<MiniMap>` without `position`: where it is put now, pinned bottom right in 3.0. */
export function warnAboutMiniMapPosition(): void {
  tellOnce(
    'minimap-position',
    "in 3.0 a <MiniMap> without `position` is pinned to the canvas's bottom right, as in React Flow 13; now it " +
      'sits where you put it. To keep it there, nothing is needed on 2.x, and on 3.0 pass position={null}.',
  );
}

/** A `<MiniMap>` pressed to pan without `pannable`: it pans by default now, and only when asked in 3.0. */
export function warnAboutMiniMapPan(): void {
  tellOnce(
    'minimap-pan',
    'in 3.0 a <MiniMap> pans the view only when `pannable` is set, as in React Flow 13; this one was just ' +
      'pressed to pan without it. Add `pannable`, which 2.x takes too, to keep it panning.',
  );
}

/** A `<MiniMap zoomable>` without `zoomStep`: 10 now, React Flow 13's 1 in 3.0. */
export function warnAboutMiniMapZoomStep(): void {
  tellOnce(
    'minimap-zoom-step',
    "in 3.0 a zoomable <MiniMap> takes React Flow 13's zoomStep of 1, so a wheel tick over it zooms a tenth as " +
      'far as it does now (10). Pass zoomStep={10}, which 2.x takes too, to keep how far it zooms.',
  );
}
