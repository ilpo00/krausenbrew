export type Spell = { failure_id: string; started_at: number; failed_logged: boolean; rejected_logged: boolean };

export type Draft = {
  table: string;
  id: string;
  owner_id: string;
  base_version: number;
  base_body: unknown;
  body: unknown;
  schema_version: number;
  local_seq: number;
  dirty_since: number;
  attempts: number;
  last_error: string | null;
  spell: Spell | null;
};

export type EventKind = "save_failed" | "save_recovered" | "save_conflict" | "save_rejected" | "local_store_failed";

export type OutboxEvent = {
  id: string;
  kind: EventKind;
  subject_table: string | null;
  subject_id: string | null;
  payload: Record<string, unknown>;
  occurred_at: string;
};

export interface DraftStore {
  put(draft: Draft): Promise<void>;
  get(table: string, id: string): Promise<Draft | undefined>;
  remove(table: string, id: string): Promise<void>;
  putEvent(event: OutboxEvent): Promise<void>;
  listEvents(): Promise<OutboxEvent[]>;
  removeEvents(ids: string[]): Promise<void>;
}

export type SaveRequest = {
  table: string;
  id: string;
  expectedVersion: number;
  schemaVersion: number;
  body: unknown;
  overwriteReason: "conflict" | null;
};

export type SaveResponse =
  | { status: "ok"; version: number }
  | { status: "conflict"; version: number; serverBody: unknown }
  | { status: "rejected"; reason: string };

export type FailureClass = "network" | "auth" | "server" | "timeout";

export class TransportError extends Error {
  constructor(
    readonly failure: FailureClass,
    readonly httpStatus: number | null = null,
  ) {
    super(failure);
  }
}

export interface Transport {
  save(request: SaveRequest, signal: AbortSignal): Promise<SaveResponse>;
  sendEvents(events: OutboxEvent[], signal: AbortSignal): Promise<void>;
  refreshSession(): Promise<boolean>;
  currentUserId(): Promise<string | null>;
}

export type SyncStatus = "synced" | "pending" | "local-only" | "auth-required" | "rejected" | "no-local-store";

export type DocStatus = { status: SyncStatus; reason: string | null; localStoreFailed: boolean };
