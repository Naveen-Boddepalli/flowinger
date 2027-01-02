import type { Feature } from '../features.ts';
import { useKeyTracking } from '../useKeyTracking.ts';
import { installSelection, type SelectionApi } from './selection.engine.ts';
import { isInteractive } from '../pointer.ts';

export type { SelectionApi } from './selection.engine.ts';

/**
 * Selecting by interaction: a click (Shift, Ctrl or ⌘ adds or removes), Enter and Space on a focused node
 * or edge and Escape letting go of it, a click on the empty canvas clearing it, and Escape on the canvas
 * itself (with `keyboardNavigation`) — all of it
 * behind `elementsSelectable`, and a node's or edge's own `selectable: false` opts it out.
 *
 * What is *selected* is not this feature's: a controlled node's `selected` is drawn, `onSelectionChange`
 * and `useOnSelectionChange` report, and `useNodes` and the instance read it, on any canvas. This is only
 * what changes it from the pointer and keyboard. Dragging a selection and drawing a selection box build on
 * it.
 */
export const selectionFeature: Feature<SelectionApi> = {
  name: 'selection',
  install: installSelection,

  useCanvas({ store, props }) {
    const { elementsSelectable = false, keyboardNavigation = false, multiSelectionKeyCode } = props;
    const { clearSelection, keys } = store.api(selectionFeature);
    keys.multi = multiSelectionKeyCode;
    useKeyTracking(multiSelectionKeyCode);
    return {
      // Nodes and edges are selectable; whether the canvas allows it (`elementsSelectable`) is the canvas's to say.
      selectable: true,
      // A click on the bare canvas drops the selection.
      onPaneClick: () => {
        if (elementsSelectable) clearSelection();
      },
      // Escape drops it too, when the canvas is a tab stop — but only if there is something to drop;
      // otherwise Escape belongs to whatever else wants it (a dialog this canvas sits in, say).
      onKeyDown: (e) => {
        if (!keyboardNavigation || e.key !== 'Escape') return false;
        if (e.target !== e.currentTarget || e.ctrlKey || e.metaKey || e.altKey || !store.hasSelection()) return false;
        clearSelection();
        e.preventDefault();
        return true;
      },
    };
  },

  useNode({ store, node, selectable }) {
    const { selectNode, unselect, isMulti } = store.api(selectionFeature);
    return {
      // Selectable means reachable from the keyboard too. (Not selectable is not a refusal: `false` is
      // for a feature that says so outright.)
      ...(selectable ? { focusable: true } : {}),
      // A click on a control inside the node is that control's, not a selection.
      onClick: (e) => {
        if (selectable && !isInteractive(e.target, store.getOptions().ignored)) selectNode(node.id, isMulti(e));
      },
      onKeyDown: (e) => {
        // Escape lets go of it, as React Flow's does; when it was not selected, Escape is someone else's.
        if (e.key === 'Escape') {
          if (selectable && unselect(node.id)) e.preventDefault();
          return;
        }
        if (e.key !== 'Enter' && e.key !== ' ') return;
        e.preventDefault(); // Space would otherwise scroll the page
        selectNode(node.id, e.shiftKey);
      },
    };
  },

  useEdge({ store, edge, selectable }) {
    const { selectEdge, unselect, isMulti } = store.api(selectionFeature);
    return {
      onClick: (e) => {
        if (selectable) selectEdge(edge.id, isMulti(e));
      },
      onKeyDown: (e) => {
        if (e.key === 'Escape') {
          if (selectable && unselect(edge.id, true)) e.preventDefault();
          return;
        }
        if (e.key !== 'Enter' && e.key !== ' ') return;
        e.preventDefault();
        selectEdge(edge.id, e.shiftKey);
      },
    };
  },
};
