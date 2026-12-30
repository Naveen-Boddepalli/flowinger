import { useRef, useSyncExternalStore } from 'react';
import { useFlowingerStore } from '../context.ts';
import type { Feature } from '../features.ts';
import { isKeyHeld } from '../keys.ts';
import { useKeyTracking } from '../useKeyTracking.ts';
import { DRAG_THRESHOLD, capturePointer, releasePointer } from '../pointer.ts';
import { autoPanFeature } from './autoPan.ts';
import { installBoxSelect, type BoxSelectApi } from './boxSelect.engine.ts';
import { selectionFeature } from './selection.ts';

export type { BoxSelectApi } from './boxSelect.engine.ts';

interface BoxState {
  pointerId: number;
  startX: number;
  startY: number;
  /** The pane's place on the page, so the box can be worked in pane pixels. */
  left: number;
  top: number;
  active: boolean;
  /** What stays selected under it, when Ctrl or ⌘ held the selection at the start. */
  base: { nodes: ReadonlySet<string>; edges: ReadonlySet<string> } | null;
  /** The pointer's latest place, and the view as the box last saw it: held at an edge, the view moves under both. */
  pointer: { x: number; y: number };
  view: { x: number; y: number };
  stopAutoPan: (() => void) | null;
}

/** The rectangle dragged out to select with: in pane pixels, over the diagram. */
function SelectionBox() {
  const store = useFlowingerStore();
  const { getSelectionRect, subscribeSelectionRect } = store.api(boxSelectFeature);
  const rect = useSyncExternalStore(subscribeSelectionRect, getSelectionRect, () => null);
  if (!rect) return null;
  return (
    <div
      className="flowinger-selection react-flow__selection"
      style={{
        position: 'absolute',
        left: rect.x,
        top: rect.y,
        width: rect.width,
        height: rect.height,
        boxSizing: 'border-box',
        border: '1px dashed var(--flowinger-selected, #38bdf8)',
        background: 'color-mix(in srgb, var(--flowinger-selected, #38bdf8) 12%, transparent)',
        pointerEvents: 'none',
        zIndex: 4,
      }}
    />
  );
}

/**
 * Selecting by dragging a box over the pane: with `selectionOnDrag`, or with Shift held (both need
 * `elementsSelectable`). `selectionMode`, `onSelectionStart` and `onSelectionEnd` belong to it.
 */
export const boxSelectFeature: Feature<BoxSelectApi> = {
  name: 'boxSelect',
  needs: [selectionFeature, autoPanFeature],
  install: installBoxSelect,

  useCanvas({ store, props, suppressPaneClick }) {
    const { elementsSelectable = false, selectionOnDrag = false, selectionMode = 'full' } = props;
    const { onSelectionStart, onSelectionEnd, selectionKeyCode = 'Shift', paneDragThreshold } = props;
    const { boxSelect, endBoxSelect } = store.api(boxSelectFeature);
    const { isMulti } = store.api(selectionFeature);
    const autoPan = store.api(autoPanFeature);
    autoPan.config.select = props.autoPanOnSelection ?? true;
    useKeyTracking(selectionKeyCode);
    const box = useRef<BoxState | null>(null);
    return {
      // A bare press on the pane draws a selection box when that is asked for (always with Shift);
      // everything else falls through to panning.
      onPointerDown: (e) => {
        if (
          !(
            elementsSelectable &&
            e.button === 0 &&
            e.target === e.currentTarget &&
            (selectionOnDrag || isKeyHeld(selectionKeyCode, e))
          )
        ) {
          return false;
        }
        const rect = e.currentTarget.getBoundingClientRect();
        const keep = isMulti(e, true) ? store.getSelection() : null;
        box.current = {
          pointerId: e.pointerId,
          startX: e.clientX,
          startY: e.clientY,
          left: rect.left,
          top: rect.top,
          active: false,
          pointer: { x: e.clientX, y: e.clientY },
          view: store.getViewport(),
          stopAutoPan: null,
          base: keep && {
            nodes: new Set(keep.nodes.map((n) => n.id)),
            edges: new Set(keep.edges.map((n) => n.id)),
          },
        };
        return true;
      },
      onPointerMove: (e) => {
        const b = box.current;
        if (b?.pointerId !== e.pointerId) return false;
        b.pointer = { x: e.clientX, y: e.clientY };
        const draw = () => {
          boxSelect(
            {
              x: Math.min(b.startX, b.pointer.x) - b.left,
              y: Math.min(b.startY, b.pointer.y) - b.top,
              width: Math.abs(b.pointer.x - b.startX),
              height: Math.abs(b.pointer.y - b.startY),
              startX: b.startX - b.left,
              startY: b.startY - b.top,
            },
            selectionMode,
            b.base,
          );
        };
        if (!b.active) {
          const moved = Math.hypot(e.clientX - b.startX, e.clientY - b.startY);
          // A box starts where a pan would: past `paneDragThreshold`, else the engine's own threshold.
          if (paneDragThreshold === undefined ? moved < DRAG_THRESHOLD : moved <= paneDragThreshold) return true;
          b.active = true;
          suppressPaneClick(); // the click that ends it is not a click on the pane
          capturePointer(e.currentTarget, e.pointerId);
          onSelectionStart?.(e);
          // Held at the pane's edge, the view pans — and the box's corner, which is a place in the graph, goes
          // with it, so it is the box that grows, not the corner that slips.
          b.stopAutoPan = autoPan.beginAutoPan(
            'select',
            () => b.pointer,
            () => {
              const view = store.getViewport();
              b.startX += view.x - b.view.x;
              b.startY += view.y - b.view.y;
              b.view = view;
              draw();
            },
          );
        }
        draw();
        return true;
      },
      onPointerEnd: (e) => {
        const b = box.current;
        if (b?.pointerId !== e.pointerId) return false;
        box.current = null;
        b.stopAutoPan?.();
        if (b.active) {
          releasePointer(e.currentTarget, e.pointerId);
          endBoxSelect();
          onSelectionEnd?.(e);
          // Leave focus where the delete key will find it.
          e.currentTarget.focus({ preventScroll: true });
        }
        return true;
      },
      ...(selectionOnDrag && elementsSelectable ? { style: { cursor: 'crosshair' } } : {}),
    };
  },

  Layer: SelectionBox,
};
