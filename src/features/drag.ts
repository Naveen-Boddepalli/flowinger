import { useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react';
import type { Feature, NodeBits } from '../features.ts';
import { DRAG_THRESHOLD, capturePointer, isInteractive, releasePointer } from '../pointer.ts';
import type { XYPosition } from '../types.ts';
import { useIsomorphicLayoutEffect } from '../useIsomorphicLayoutEffect.ts';
import { autoPanFeature } from './autoPan.ts';
import { selectionFeature } from './selection.ts';
import { installDrag, type DragApi, type DragSession } from './drag.engine.ts';

export type { DragApi, DragSession } from './drag.engine.ts';

interface DragState {
  pointerId: number;
  startX: number;
  startY: number;
  /** Null until the pointer has travelled `DRAG_THRESHOLD`; then the drag proper. */
  session: DragSession | null;
  /** Where the press was, in graph space — so a drag is measured in the graph, which auto-pan moves under it. */
  startGraph: XYPosition;
  /** The pointer's latest event, for a drag that goes on with the pointer standing still at the pane's edge. */
  latest: ReactPointerEvent<HTMLDivElement> | null;
  stopAutoPan: (() => void) | null;
}

const ARROWS: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

/**
 * Stops the click the browser sends after a release, wherever it lands: heard first, on the window, and only that
 * one — it comes in the same task as the release, so the listener goes in the next, or at the next press. A click
 * made by code (`el.click()`, not trusted) is not the browser's, and goes through.
 */
function swallowNextClick(view: Window): void {
  const done = () => {
    view.removeEventListener('click', swallow, true);
    view.removeEventListener('pointerdown', done, true);
  };
  const swallow = (e: MouseEvent) => {
    if (!e.isTrusted) return;
    done();
    e.preventDefault();
    e.stopImmediatePropagation();
  };
  view.addEventListener('click', swallow, true);
  view.addEventListener('pointerdown', done, true);
  setTimeout(done, 0);
}

/**
 * Dragging nodes: `nodesDraggable` and a node's own `draggable`, snapping to a grid, `nodeExtent` and
 * `extent`, dragging a selection together, sub-flows that grow to hold a child (`expandParent`), the
 * arrow keys, and the `onNodeDrag*` callbacks.
 */
export const dragFeature: Feature<DragApi> = {
  name: 'drag',
  needs: [autoPanFeature, selectionFeature],
  install: installDrag,
  useCanvas({ store, props }) {
    const { config } = store.api(dragFeature);
    config.selectOnDrag = props.selectNodesOnDrag ?? true;
    config.clickDistance = props.nodeClickDistance;
    config.onSelectionDragStart = props.onSelectionDragStart;
    config.onSelectionDrag = props.onSelectionDrag;
    config.onSelectionDragStop = props.onSelectionDragStop;
    return undefined;
  },

  useNode({ store, node, draggable, selected, justDragged }): NodeBits {
    const { beginNodeDrag, nudgeSelection, config } = store.api(dragFeature);
    const { beginAutoPan } = store.api(autoPanFeature);
    const { isMulti } = store.api(selectionFeature);
    const drag = useRef<DragState | null>(null);
    /** Stops watching for a press to become a drag; null when nothing is being watched. */
    const stopClaiming = useRef<(() => void) | null>(null);
    const [dragging, setDragging] = useState(false);
    /** How far a press travels to become a drag: the canvas's `nodeDragThreshold`, else the engine's own. */
    // A press becomes a drag once it has moved further than this, as in React Flow (`distance > nodeDragThreshold`).
    const threshold = () => store.getOptions().nodeDragThreshold ?? DRAG_THRESHOLD;

    useIsomorphicLayoutEffect(
      () => () => {
        stopClaiming.current?.();
        drag.current?.stopAutoPan?.();
      },
      [],
    );

    const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
      if (!draggable || e.button !== 0 || isInteractive(e.target, store.getOptions().ignored)) return;
      if (store.isPinching()) return;
      // With a drag handle, only a press on it drags; elsewhere the canvas pans.
      if (node.dragHandle && !(e.target instanceof Element && e.target.closest(node.dragHandle))) return;
      // Claimed from the first press, so the canvas underneath does not start a
      // pan — even though the drag proper only begins past the threshold.
      e.stopPropagation();
      const pressed: DragState = {
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        session: null,
        startGraph: store.instance.screenToFlowPosition({ x: e.clientX, y: e.clientY }),
        latest: null,
        stopAutoPan: null,
      };
      drag.current = pressed;

      // The pointer is only captured once the press has become a drag (capturing at
      // once would send the click of anything inside the node to the node). Until
      // then a quick move can leave the node — landing on the pane, or on the node
      // beneath — and its events would go there, never reaching this one. So watch
      // the window for the move that crosses the threshold and capture then, wherever
      // the pointer is; every move after that comes here.
      const element = e.currentTarget;
      stopClaiming.current?.();
      const stop = (ev?: PointerEvent) => {
        window.removeEventListener('pointermove', claim, true);
        window.removeEventListener('pointerup', stop, true);
        window.removeEventListener('pointercancel', stop, true);
        if (stopClaiming.current === stop) stopClaiming.current = null;
        // Let go of off the node, before it was a drag: the browser's click goes to what is under both the press
        // and the release — the pane, which would take it as its own and clear the selection. As in React Flow
        // 13.0.0-next.3, that click is no one's.
        if (ev?.type === 'pointerup' && ev.pointerId === pressed.pointerId && !(ev.target instanceof Node && element.contains(ev.target))) {
          swallowNextClick(ev.view ?? window);
        }
      };
      const claim = (ev: PointerEvent) => {
        if (ev.pointerId !== pressed.pointerId) return;
        if (drag.current !== pressed || pressed.session) {
          stop();
          return;
        }
        if (Math.hypot(ev.clientX - pressed.startX, ev.clientY - pressed.startY) <= threshold()) return;
        capturePointer(element, pressed.pointerId);
        stop();
      };
      window.addEventListener('pointermove', claim, true);
      window.addEventListener('pointerup', stop, true);
      window.addEventListener('pointercancel', stop, true);
      stopClaiming.current = stop;
    };

    /** Moves the dragged nodes to where the pointer is *in the graph*, from where it was when pressed. */
    const moveTo = (d: DragState, e: ReactPointerEvent<HTMLDivElement>) => {
      d.latest = e;
      const at = store.instance.screenToFlowPosition({ x: e.clientX, y: e.clientY });
      d.session?.move(e, at.x - d.startGraph.x, at.y - d.startGraph.y);
    };

    /** A second finger made this a pinch: the drag ends where the node is, and the pinch has the fingers. */
    const giveWay = (d: DragState, e: ReactPointerEvent<HTMLDivElement>) => {
      drag.current = null;
      d.stopAutoPan?.();
      if (!d.session) return;
      releasePointer(e.currentTarget, e.pointerId);
      setDragging(false);
      d.session.end(e);
    };

    const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
      const d = drag.current;
      if (d?.pointerId !== e.pointerId) return;
      if (store.isPinching()) {
        giveWay(d, e);
        return;
      }
      if (!d.session) {
        if (Math.hypot(e.clientX - d.startX, e.clientY - d.startY) <= threshold()) return;
        d.session = beginNodeDrag(node, e, isMulti(e));
        justDragged.current = true;
        setDragging(true);
        capturePointer(e.currentTarget, e.pointerId);
        // Held near the pane's edge the view pans, and the nodes must follow the pointer across it.
        const started = d;
        d.stopAutoPan = beginAutoPan(
          'node',
          () => (started.latest ? { x: started.latest.clientX, y: started.latest.clientY } : null),
          () => {
            if (started.latest) moveTo(started, started.latest);
          },
        );
      }
      e.stopPropagation();
      moveTo(d, e);
    };

    const onPointerEnd = (e: ReactPointerEvent<HTMLDivElement>) => {
      const d = drag.current;
      if (d?.pointerId !== e.pointerId) return;
      drag.current = null;
      d.stopAutoPan?.();
      if (!d.session) {
        // A flick: one move far past the threshold, then the release. The move that crosses the threshold
        // is delivered to whatever is under the pointer — the capture it triggers only takes effect from
        // the next event — so the node never saw the pointer travel, and with no move after it the drag
        // would be lost. The release is the capture's first event: begin the drag, and end it, there.
        if (e.type === 'pointerup' && Math.hypot(e.clientX - d.startX, e.clientY - d.startY) > threshold()) {
          const session = beginNodeDrag(node, e, isMulti(e));
          justDragged.current = true;
          const at = store.instance.screenToFlowPosition({ x: e.clientX, y: e.clientY });
          session.move(e, at.x - d.startGraph.x, at.y - d.startGraph.y);
          e.stopPropagation();
          releasePointer(e.currentTarget, e.pointerId);
          session.end(e);
        } else if (
          e.type === 'pointerup' &&
          config.clickDistance !== undefined &&
          Math.hypot(e.clientX - d.startX, e.clientY - d.startY) > config.clickDistance
        ) {
          // Moved too far to be a click, and not far enough to be a drag: the click that follows is not one.
          justDragged.current = true;
        }
        return;
      }
      e.stopPropagation();
      releasePointer(e.currentTarget, e.pointerId);
      setDragging(false);
      d.session.end(e);
    };

    const onKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
      const arrow = ARROWS[e.key];
      if (!arrow) return;
      // A selected node moves with the arrow keys, as with a drag. An unselected
      // one leaves them to the page.
      if (!selected) return;
      e.preventDefault();
      nudgeSelection(arrow[0], arrow[1], e.shiftKey);
    };

    return {
      onPointerDown,
      onPointerMove,
      onPointerEnd,
      onKeyDown,
      dragging,
      ...(draggable ? { style: { cursor: dragging ? 'grabbing' : 'grab' } } : {}),
    };
  },
};
