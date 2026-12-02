/**
 * Sends queued operations to the server in order. Stops at the first network
 * failure (the rest stay queued and are retried later). A rejection by the
 * server (validation, permission) drops that operation and asks for a reload
 * so the device matches the server again.
 */
import type { RemoteCall, SyncOp } from './ops';
import { toRemoteCall } from './ops';
import type { WorkspaceSnapshot } from './rows';

export interface QueuedOp {
  /** Local id of the queue entry. */
  qid: string;
  op: SyncOp;
  attempts: number;
}

export class SyncError extends Error {
  constructor(
    message: string,
    /** True for network failures and server outages: try again later. */
    readonly retryable: boolean,
  ) {
    super(message);
    this.name = 'SyncError';
  }
}

export interface SyncTransport {
  call(c: RemoteCall): Promise<unknown>;
  /** Everything in the signed-in user's workspace, or null if they have none yet. */
  loadSnapshot(): Promise<WorkspaceSnapshot | null>;
}

export interface FlushResult {
  remaining: QueuedOp[];
  rejected: { op: SyncOp; message: string }[];
  /** The server's result differs from the device's (rejection or server-side duplicate). */
  needsReload: boolean;
  offline: boolean;
}

export async function flushOutbox(
  queue: readonly QueuedOp[],
  transport: SyncTransport,
  workspaceId: string,
): Promise<FlushResult> {
  const rejected: FlushResult['rejected'] = [];
  let needsReload = false;
  for (let i = 0; i < queue.length; i++) {
    const entry = queue[i]!;
    try {
      const result = await transport.call(toRemoteCall(entry.op, workspaceId));
      if (entry.op.kind === 'recordReceipt' && isDuplicateResult(result)) needsReload = true;
    } catch (e) {
      const err =
        e instanceof SyncError
          ? e
          : new SyncError(e instanceof Error ? e.message : String(e), true);
      if (err.retryable) {
        const rest = queue
          .slice(i)
          .map((q, j) => (j === 0 ? { ...q, attempts: q.attempts + 1 } : q));
        return { remaining: rest, rejected, needsReload, offline: true };
      }
      rejected.push({ op: entry.op, message: err.message });
      needsReload = true;
    }
  }
  return { remaining: [], rejected, needsReload, offline: false };
}

function isDuplicateResult(r: unknown): boolean {
  return typeof r === 'object' && r !== null && (r as { kind?: unknown }).kind === 'duplicate';
}

/** Postgres error codes that mean "the request itself is wrong", so retrying cannot help. */
const PERMANENT = /^(22|23|42|P0)/;

export function classifyPostgresError(err: {
  code?: string;
  message: string;
  status?: number;
}): SyncError {
  if (err.code && PERMANENT.test(err.code)) return new SyncError(err.message, false);
  if (
    err.status !== undefined &&
    err.status >= 400 &&
    err.status < 500 &&
    err.status !== 408 &&
    err.status !== 429
  ) {
    return new SyncError(err.message, false);
  }
  return new SyncError(err.message, true);
}
