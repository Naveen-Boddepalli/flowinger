import type { EngineContext, Feature } from '../features.ts';
import type { Edge, HandleType } from '../types.ts';
import { connectEngine } from './connect.engine.ts';

export interface ReconnectApi {
  /**
   * Begins dragging one end of an edge to another handle: the *other* end stays
   * where it is, and the drag is a connection from it — so it snaps, is vetoed and
   * cancelled just like one — which on release is reported as a reconnection.
   */
  startReconnect: (edge: Edge, end: HandleType, at: PointerEvent) => void;
}

/** The engine half of reconnecting, with no React in it. */
export function installReconnect(ctx: EngineContext): ReconnectApi {
  const { beginConnection } = ctx.api(connectEngine);
  const startReconnect: ReconnectApi['startReconnect'] = (edge, end, at) => {
    const fixed: HandleType = end === 'source' ? 'target' : 'source';
    const nodeId = end === 'source' ? edge.target : edge.source;
    const record = ctx.findHandle(nodeId, end === 'source' ? edge.targetHandle : edge.sourceHandle, fixed);
    if (record) beginConnection(nodeId, record, at, { edge, end });
  };
  return { startReconnect };
}

/** The feature itself, for a canvas that is not React's. */
export const reconnectEngine: Feature<ReconnectApi> = { name: 'reconnect', needs: [connectEngine], install: installReconnect };
