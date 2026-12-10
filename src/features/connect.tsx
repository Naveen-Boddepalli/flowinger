import { useCallback, useId, useRef, useSyncExternalStore } from 'react';
import { useFlowingerStore } from '../context.ts';
import type { Feature } from '../features.ts';
import type { FlowingerEdgesProps } from '../FlowingerEdges.tsx';
import { HIDDEN } from '../hidden.ts';
import { pathFor } from '../paths.ts';
import { isInteractive } from '../pointer.ts';
import { ConnectionLineType } from '../types.ts';
import type { A11yApi } from './a11y.tsx';
import { autoPanFeature } from './autoPan.ts';
import { installConnect, said, type ConnectApi } from './connect.engine.ts';

export type { ConnectApi } from './connect.engine.ts';

/** How far a tap may drift, in screen pixels, and still be the tap that pressed near a handle. */
const TAP_SLOP = 10;

/** The line being dragged out of a handle, drawn in the topmost edge layer. */
function ConnectionLine({
  connectionLineType = ConnectionLineType.Bezier,
  connectionLineStyle,
  connectionLineComponent: CustomConnectionLine,
}: FlowingerEdgesProps) {
  const store = useFlowingerStore();
  const connection = useSyncExternalStore(store.subscribeConnection, store.getConnection, () => null);
  if (!connection) return null;
  if (CustomConnectionLine) {
    return (
      <g className="flowinger-connection-line react-flow__connection" style={{ pointerEvents: 'none' }}>
        <CustomConnectionLine
          fromX={connection.start.x}
          fromY={connection.start.y}
          fromPosition={connection.startPosition}
          toX={connection.end.x}
          toY={connection.end.y}
          toPosition={connection.endPosition}
          connectionLineType={connectionLineType}
          connectionLineStyle={connectionLineStyle}
          isValid={connection.isValid}
        />
      </g>
    );
  }
  return (
    <path
      className="flowinger-connection-line react-flow__connection-path"
      d={pathFor(connectionLineType, connection.start, connection.startPosition, connection.end, connection.endPosition).d}
      fill="none"
      stroke="var(--flowinger-selected, #38bdf8)"
      strokeWidth={2}
      strokeDasharray="5 4"
      // Never takes events, whatever the style says: under the pointer it would hide the handle it is over.
      style={{ ...connectionLineStyle, pointerEvents: 'none' }}
    />
  );
}

/**
 * Connecting: dragging a line out of a `<Handle>` (with `nodesConnectable`) and dropping it on another —
 * `onConnect`, `onConnectStart`, `onConnectEnd`, `isValidConnection`, `connectionMode`, and the line
 * itself (`connectionLineType`, `connectionLineStyle`, `connectionLineComponent`).
 */
export const connectFeature: Feature<ConnectApi> = {
  name: 'connect',
  needs: [autoPanFeature],
  install: installConnect,

  useCanvas({ store, props }) {
    const { config, handleNearTouch, beginConnection, clickConnect, cancelPress, endOnPane } = store.api(connectFeature);
    config.dragThreshold = props.connectionDragThreshold ?? 1;
    config.radius = props.connectionRadius ?? 20;
    config.reconnectRadius = props.reconnectRadius ?? 10;
    config.connectOnClick = props.connectOnClick ?? true;
    config.onClickStart = props.onClickConnectStart;
    config.onClickEnd = props.onClickConnectEnd;
    config.isPinching = store.isPinching;
    config.keyboard = props.disableKeyboardA11y !== true;
    config.labels = props.ariaLabelConfig ?? {};
    // Unique per canvas, and the same on the server and the client.
    config.id = `flowinger-connect-${useId().replace(/[^A-Za-z0-9_-]/g, '')}`;
    // Said in `a11yFeature`'s live region, on a canvas that has it.
    config.say = (store.apiOf('a11y') as A11yApi | undefined)?.say ?? config.say;
    // A press near a handle, waiting for the click a tap ends with.
    const tap = useRef<{ nodeId: string; el: HTMLElement; x: number; y: number } | null>(null);
    return {
      // Escape anywhere in the canvas lets go of a connection begun by a click or a press.
      onKeyDown: (e) => {
        if (e.key !== 'Escape' || !cancelPress()) return false;
        e.preventDefault();
        return true;
      },
      onPaneClick: (e) => endOnPane(e.nativeEvent),
      props: {
        // A finger that lands near a handle is on it: the press starts a connection from it, as a press on the
        // handle would, and the click a tap ends with is the handle's (`connectOnClick`). Only on the bare pane
        // or a node — not on an edge, a control, or what a node keeps for itself (`nodrag`, a button…).
        onPointerDownCapture: (e) => {
          tap.current = null;
          if (e.pointerType !== 'touch' || !e.isPrimary || !(e.target instanceof Element)) return;
          if (e.target.closest('[data-handletype]')) return; // on a handle already: its own
          const nodeEl = e.target.closest<HTMLElement>('.react-flow__node');
          const onPane = e.target === e.currentTarget;
          if (!onPane && (!nodeEl || isInteractive(e.target, store.getOptions().ignored))) return;
          const hit = handleNearTouch(e.clientX, e.clientY, onPane ? null : (nodeEl?.dataset.id ?? null));
          if (!hit) return;
          e.stopPropagation();
          e.preventDefault();
          tap.current = { nodeId: hit.nodeId, el: hit.record.el, x: e.clientX, y: e.clientY };
          beginConnection(hit.nodeId, hit.record, e.nativeEvent, null);
        },
        onClickCapture: (e) => {
          const near = tap.current;
          tap.current = null;
          if (!near || e.target === near.el || Math.hypot(e.clientX - near.x, e.clientY - near.y) > TAP_SLOP) return;
          e.stopPropagation();
          clickConnect(near.nodeId, near.el, e.nativeEvent);
        },
      },
    };
  },

  useNode({ store, node }) {
    const { startConnection, clickConnect, keys } = store.api(connectFeature);
    const id = node.id;
    // Stable, so a node's context — and every handle reading it — is not remade on each render.
    const start = useCallback(
      (handle: HTMLElement, at: PointerEvent) => {
        startConnection(id, handle, at);
      },
      [startConnection, id],
    );
    const click = useCallback(
      (handle: HTMLElement, at: MouseEvent) => {
        clickConnect(id, handle, at);
      },
      [clickConnect, id],
    );
    return { startConnection: start, clickConnect: click, handleProps: keys.handleProps, props: keys.nodeProps };
  },

  Layer: HandleHint,
  EdgesLayer: ConnectionLine,
};

/** The hint every handle that can be operated from the keyboard points at (`aria-describedby`). */
function HandleHint() {
  const { config } = useFlowingerStore().api(connectFeature);
  return config.keyboard ? (
    <div id={`${config.id}-handle-desc`} style={HIDDEN}>
      {said(config.labels, 'handle.a11yDescription.default')}
    </div>
  ) : null;
}
