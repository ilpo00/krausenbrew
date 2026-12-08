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
  stale_logged?: boolean;
};

export type EditSession = { table: string; id: string; started_at: number; last_edit_at: number; edits: number };

export type EventKind =
  | "save_failed"
  | "save_recovered"
  | "save_conflict"
  | "save_rejected"
  | "local_store_failed"
  | "draft_stale"
  | "entry_session"
  | "generation_requested"
  | "generation_saved"
  | "generation_discarded";

export type OutboxEvent = {
  id: string;
  kind: EventKind;
  subject_table: string | null;
  subject_id: string | null;
  payload: Record<string, unknown>;
  occurred_at: string;
};

export type DocRef = { table: string; id: string };

export type PendingRow = {
  table: string;
  id: string;
  owner_id: string;
  row: Record<string, unknown>;
  queued_at: number;
  attempts: number;
  last_error: string | null;
  rejected: boolean;
  after: DocRef | null;
};

export interface DraftStore {
  put(draft: Draft): Promise<void>;
  get(table: string, id: string): Promise<Draft | undefined>;
  remove(table: string, id: string): Promise<void>;
  listDrafts(): Promise<Draft[]>;
  putSession(session: EditSession): Promise<void>;
  getSession(table: string, id: string): Promise<EditSession | undefined>;
  removeSession(table: string, id: string): Promise<void>;
  putEvent(event: OutboxEvent): Promise<void>;
  listEvents(): Promise<OutboxEvent[]>;
  removeEvents(ids: string[]): Promise<void>;
  putRow(row: PendingRow): Promise<void>;
  listRows(table: string): Promise<PendingRow[]>;
  removeRow(table: string, id: string): Promise<void>;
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

export type KeepRequest = { table: string; id: string; version: number };

export type KeepResponse = { status: "ok" } | { status: "rejected"; reason: string };

export type InsertRequest = { table: string; id: string; row: Record<string, unknown> };

export type InsertResponse = { status: "ok" } | { status: "rejected"; reason: string };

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
  insertRow(request: InsertRequest, signal: AbortSignal): Promise<InsertResponse>;
  keepRevision(request: KeepRequest, signal: AbortSignal): Promise<KeepResponse>;
  refreshSession(): Promise<boolean>;
  currentUserId(): Promise<string | null>;
}

export type SyncStatus = "synced" | "pending" | "local-only" | "auth-required" | "rejected" | "no-local-store";

export type DocStatus = { status: SyncStatus; reason: string | null; localStoreFailed: boolean };

export const DELETED_REASON = "deleted";

export const isDeleted = (status: DocStatus) => status.status === "rejected" && status.reason === DELETED_REASON;
