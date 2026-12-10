import type { EngineContext, Feature } from '../features.ts';
import { isKeyHeld, type Modifiers } from '../keys.ts';
import type { EdgeChange, KeyCode, Node, NodeChange } from '../types.ts';

export interface SelectionApi {
  /** Whether a click, or Enter and Space, may select it: what the node says itself, else the canvas's `elementsSelectable`. */
  isSelectable: (node: Node) => boolean;
  /**
   * Makes exactly these nodes and edges the selection. Controlled, that is a
   * list of `select` changes for whoever owns the state; otherwise it is done
   * here and the affected nodes are told.
   */
  setSelection: (nodeIds: ReadonlySet<string>, edgeIds: ReadonlySet<string>) => void;
  /**
   * Selects a node — replacing the selection, or with `additive` toggling it in
   * or out. Selecting what is already the whole selection changes nothing, and
   * says nothing.
   */
  selectNode: (id: string, additive?: boolean) => void;
  /** Selects an edge, replacing the selection or — `additive` — toggling it in or out. */
  selectEdge: (id: string, additive?: boolean) => void;
  clearSelection: () => void;
  /** Takes one node — or, with `edge`, one edge — out of the selection; false if it was not in it. */
  unselect: (id: string, edge?: boolean) => boolean;
  /**
   * Whether a press adds to the selection rather than replacing it: `multiSelectionKeyCode` where it is given,
   * else Shift, Control or ⌘. A box (`box`) keeps what is selected only with Control or ⌘ by default, because
   * Shift is what draws it.
   */
  isMulti: (e: Modifiers, box?: boolean) => boolean;
  /** What the canvas was last given for `multiSelectionKeyCode`; written by `useCanvas`. */
  readonly keys: { multi: KeyCode | null | undefined };
}

/** The engine half of selecting, with no React in it: what a click, a key or a box selects. */
export function installSelection(ctx: EngineContext): SelectionApi {
  const isSelectable: SelectionApi['isSelectable'] = (n) => n.selectable ?? ctx.options.elementsSelectable;

  const setSelection: SelectionApi['setSelection'] = (nodeIds, edgeIds) => {
    const nodeChanges: NodeChange[] = [];
    const flipped: string[] = [];
    for (const n of ctx.nodes) {
      const now = ctx.isSelected(n.id);
      const next = nodeIds.has(n.id);
      if (now === next) continue;
      if (ctx.nodesControlled()) nodeChanges.push({ type: 'select', id: n.id, selected: next });
      else {
        if (next) ctx.ownSelection.nodes.add(n.id);
        else ctx.ownSelection.nodes.delete(n.id);
        flipped.push(n.id);
      }
    }
    const edgeChanges: EdgeChange[] = [];
    let edgesFlipped = false;
    for (const e of ctx.edges) {
      const now = ctx.isEdgeSelected(e.id);
      const next = edgeIds.has(e.id);
      if (now === next) continue;
      if (ctx.edgesControlled()) edgeChanges.push({ type: 'select', id: e.id, selected: next });
      else {
        if (next) ctx.ownSelection.edges.add(e.id);
        else ctx.ownSelection.edges.delete(e.id);
        edgesFlipped = true;
      }
    }
    for (const id of flipped) ctx.notifyNode(id);
    // A selected node is drawn wherever it is — what culls must hear that it is, or no longer is, one.
    if (flipped.length > 0) ctx.changed(flipped);
    if (edgesFlipped) ctx.geometryChanged();
    ctx.emitNodeChanges(nodeChanges);
    ctx.emitEdgeChanges(edgeChanges);
    ctx.announceSelection();
  };

  const selectNode: SelectionApi['selectNode'] = (id, additive = false) => {
    const nodeIds = new Set(additive ? ctx.selectedNodeIds() : []);
    if (!additive || !nodeIds.delete(id)) nodeIds.add(id);
    setSelection(nodeIds, new Set(additive ? ctx.selectedEdgeIds() : []));
  };

  const selectEdge: SelectionApi['selectEdge'] = (id, additive = false) => {
    const edgeIds = new Set(additive ? ctx.selectedEdgeIds() : []);
    if (!additive || !edgeIds.delete(id)) edgeIds.add(id);
    setSelection(new Set(additive ? ctx.selectedNodeIds() : []), edgeIds);
  };

  const clearSelection = () => {
    setSelection(new Set(), new Set());
  };

  const unselect: SelectionApi['unselect'] = (id, edge = false) => {
    const nodeIds = new Set(ctx.selectedNodeIds());
    const edgeIds = new Set(ctx.selectedEdgeIds());
    if (!(edge ? edgeIds : nodeIds).delete(id)) return false;
    setSelection(nodeIds, edgeIds);
    return true;
  };

  const keys: SelectionApi['keys'] = { multi: undefined };
  const isMulti: SelectionApi['isMulti'] = (e, box = false) =>
    keys.multi === undefined ? e.ctrlKey || e.metaKey || (!box && e.shiftKey) : isKeyHeld(keys.multi, e);

  return { isSelectable, setSelection, selectNode, selectEdge, clearSelection, unselect, isMulti, keys };}

/** The feature itself, for a canvas that is not React's. */
export const selectionEngine: Feature<SelectionApi> = { name: 'selection', install: installSelection };
