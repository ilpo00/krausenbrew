import {
  DELETED_REASON,
  TransportError,
  type DocRef,
  type DocStatus,
  type Draft,
  type DraftStore,
  type EditSession,
  type EventKind,
  type FailureClass,
  type OutboxEvent,
  type PendingRow,
  type SaveResponse,
  type Spell,
  type SyncStatus,
  type Transport,
} from "./types";

export const SYNC_DELAY_MS = 1000;
export const SYNC_MAX_WAIT_MS = 5000;
export const REQUEST_TIMEOUT_MS = 10_000;
export const BACKOFF_START_MS = 1000;
export const BACKOFF_CAP_MS = 60_000;
export const JITTER = 0.2;
export const SESSION_GAP_MS = 30 * 60_000;
export const STALE_DRAFT_MS = 24 * 60 * 60_000;

export function backoffDelay(attempts: number, random: () => number): number {
  const base = Math.min(BACKOFF_CAP_MS, BACKOFF_START_MS * 2 ** Math.max(0, attempts - 1));
  return Math.min(BACKOFF_CAP_MS, base * (1 + JITTER * random()));
}

export function staleReason(lastError: string | null): string | null {
  if (lastError === null) return null;
  if (lastError === "network" || lastError === "auth" || lastError === "server" || lastError === "timeout" || lastError === "conflict") return lastError;
  return "rejected";
}

export type Options = {
  ownerId: string;
  store: DraftStore;
  transport: Transport;
  uuid?: () => string;
  random?: () => number;
  now?: () => number;
};

type Doc = {
  table: string;
  id: string;
  schemaVersion: number;
  baseVersion: number;
  baseBody: unknown;
  body: unknown;
  localSeq: number;
  dirtySince: number | null;
  firstCommitAt: number | null;
  attempts: number;
  lastError: string | null;
  spell: Spell | null;
  staleLogged: boolean;
  status: SyncStatus;
  reason: string | null;
  localStoreFailed: boolean;
  timer: ReturnType<typeof setTimeout> | null;
  timerKind: "commit" | "retry" | null;
  inflight: boolean;
  again: boolean;
  running: Promise<void> | null;
  conflict: { body: unknown; version: number } | null;
};

type Listener = (status: DocStatus) => void;
type RowListener = (id: string, status: DocStatus) => void;

type RowEntry = PendingRow & {
  status: SyncStatus;
  reason: string | null;
  localStoreFailed: boolean;
  timer: ReturnType<typeof setTimeout> | null;
  inflight: boolean;
};

export type RowView = { id: string; row: Record<string, unknown>; status: DocStatus };

const keyOf = (table: string, id: string) => `${table}:${id}`;

export class Outbox {
  private readonly docs = new Map<string, Doc>();
  private readonly listeners = new Map<string, Set<Listener>>();
  private readonly rows = new Map<string, RowEntry>();
  private readonly rowListeners = new Map<string, Set<RowListener>>();
  private readonly memoryEvents: OutboxEvent[] = [];
  private readonly sessions = new Map<string, EditSession>();
  private readonly discarded = new Set<string>();
  private telemetry: Promise<void> = Promise.resolve();
  private staleChecked = false;
  private flushing = false;
  private flushAgain = false;
  private readonly uuid: () => string;
  private readonly random: () => number;
  private readonly now: () => number;

  constructor(private readonly options: Options) {
    this.uuid = options.uuid ?? (() => crypto.randomUUID());
    this.random = options.random ?? Math.random;
    this.now = options.now ?? Date.now;
  }

  get ownerId(): string {
    return this.options.ownerId;
  }

  status(table: string, id: string): DocStatus {
    if (this.discarded.has(keyOf(table, id))) return { status: "rejected", reason: DELETED_REASON, localStoreFailed: false };
    const doc = this.docs.get(keyOf(table, id));
    return doc
      ? { status: doc.status, reason: doc.reason, localStoreFailed: doc.localStoreFailed }
      : { status: "synced", reason: null, localStoreFailed: false };
  }

  conflict(table: string, id: string): { body: unknown; version: number } | null {
    return this.docs.get(keyOf(table, id))?.conflict ?? null;
  }

  dismissConflict(table: string, id: string): void {
    const doc = this.docs.get(keyOf(table, id));
    if (!doc?.conflict) return;
    doc.conflict = null;
    this.notify(doc);
  }

  async keep(table: string, id: string): Promise<boolean> {
    const doc = this.docs.get(keyOf(table, id));
    if (!doc) return false;
    this.clearTimer(doc);
    while (doc.running) await doc.running;
    if (doc.dirtySince !== null && doc.status !== "auth-required" && doc.status !== "rejected") await this.sync(doc);
    while (doc.running) await doc.running;
    if (doc.dirtySince !== null) {
      this.schedule(doc);
      return false;
    }
    try {
      const response = await this.authed((signal) =>
        this.options.transport.keepRevision({ table, id, version: doc.baseVersion }, signal),
      );
      return response.status === "ok";
    } catch {
      return false;
    }
  }

  async send(table: string, id: string): Promise<void> {
    const doc = this.docs.get(keyOf(table, id));
    if (!doc) return;
    this.clearTimer(doc);
    while (doc.running) await doc.running;
    if (doc.dirtySince !== null && doc.status !== "auth-required" && doc.status !== "rejected") await this.sync(doc);
    while (doc.running) await doc.running;
  }

  async discard(table: string, id: string): Promise<void> {
    const key = keyOf(table, id);
    this.discarded.add(key);
    const doc = this.docs.get(key);
    if (doc) {
      this.clearTimer(doc);
      doc.dirtySince = null;
    }
    this.docs.delete(key);
    this.endSession(table, id);
    await this.options.store.remove(table, id).catch(() => undefined);
    this.releaseRows({ table, id });
  }

  subscribe(table: string, id: string, listener: Listener): () => void {
    const key = keyOf(table, id);
    const set = this.listeners.get(key) ?? new Set<Listener>();
    set.add(listener);
    this.listeners.set(key, set);
    return () => set.delete(listener);
  }

  async open(
    table: string,
    id: string,
    schemaVersion: number,
    server: { version: number; body: unknown } | null,
  ): Promise<{ body: unknown; fromDraft: boolean } | null> {
    const existing = this.docs.get(keyOf(table, id));
    if (existing) {
      if (server && existing.dirtySince === null && server.version > existing.baseVersion) {
        existing.baseVersion = server.version;
        existing.baseBody = server.body;
        existing.body = server.body;
        existing.conflict = null;
      }
      return { body: existing.body, fromDraft: existing.dirtySince !== null };
    }

    let draft: Draft | undefined;
    let storeFailed: unknown = null;
    try {
      draft = await this.options.store.get(table, id);
    } catch (error) {
      storeFailed = error;
    }
    if (draft && draft.owner_id !== this.options.ownerId) draft = undefined;
    await this.loadSession(table, id);
    if (this.discarded.has(keyOf(table, id))) return null;

    if (draft) {
      const doc = this.docFrom(draft);
      this.docs.set(keyOf(table, id), doc);
      this.setStatus(doc, "pending");
      this.schedule(doc, 0);
      void this.flushEvents();
      void this.checkStale();
      return { body: draft.body, fromDraft: true };
    }
    if (!server) return null;
    const doc = this.blankDoc(table, id, schemaVersion, server.version, server.body);
    doc.body = server.body;
    this.docs.set(keyOf(table, id), doc);
    if (storeFailed) await this.localStoreFailed(doc, storeFailed);
    void this.flushEvents();
    void this.checkStale();
    return { body: server.body, fromDraft: false };
  }

  async peekDraft(table: string, id: string): Promise<{ baseVersion: number; body: unknown; dirty: boolean } | null> {
    const key = keyOf(table, id);
    if (this.discarded.has(key)) return null;
    const doc = this.docs.get(key);
    if (doc) return { baseVersion: doc.baseVersion, body: doc.body, dirty: doc.dirtySince !== null };
    try {
      const draft = await this.options.store.get(table, id);
      if (!draft || draft.owner_id !== this.options.ownerId || this.discarded.has(key)) return null;
      return { baseVersion: draft.base_version, body: draft.body, dirty: true };
    } catch {
      return null;
    }
  }

  async create(table: string, id: string, schemaVersion: number, body: unknown): Promise<void> {
    const key = keyOf(table, id);
    if (this.discarded.has(key)) return;
    if (!this.docs.has(key)) this.docs.set(key, this.blankDoc(table, id, schemaVersion, 0, null));
    await this.commit(table, id, body);
  }

  async commit(table: string, id: string, body: unknown): Promise<void> {
    if (this.discarded.has(keyOf(table, id))) return;
    const doc = this.docs.get(keyOf(table, id));
    if (!doc) throw new Error(`Document ${table}:${id} is not open`);
    doc.localSeq += 1;
    doc.body = body;
    const now = this.now();
    doc.dirtySince ??= now;
    doc.firstCommitAt ??= now;
    this.trackEdit(doc, now);
    try {
      await this.options.store.put(this.draftOf(doc));
      if (doc.localStoreFailed) {
        doc.localStoreFailed = false;
        this.notify(doc);
      }
    } catch (error) {
      await this.localStoreFailed(doc, error);
      await this.sync(doc);
      return;
    }
    if (doc.status === "synced" || doc.status === "rejected" || doc.status === "no-local-store") this.setStatus(doc, "pending");
    this.schedule(doc);
  }

  async release(table: string, id: string): Promise<boolean> {
    const key = keyOf(table, id);
    const doc = this.docs.get(key);
    if (!doc) return true;
    this.clearTimer(doc);
    while (doc.running) await doc.running;
    if (doc.dirtySince !== null && doc.status !== "auth-required" && doc.status !== "rejected") await this.sync(doc);
    while (doc.running) await doc.running;
    this.clearTimer(doc);
    this.endSession(table, id);
    if (doc.dirtySince !== null && doc.localStoreFailed) {
      this.schedule(doc);
      return false;
    }
    this.docs.delete(key);
    return true;
  }

  trigger(): void {
    for (const doc of this.docs.values()) {
      if (doc.dirtySince === null || doc.status === "auth-required" || doc.status === "rejected") continue;
      void this.sync(doc);
    }
    for (const entry of this.rows.values()) if (entry.status !== "auth-required" && !entry.rejected) void this.sendRow(entry);
    void this.flushEvents();
    void this.checkStale();
  }

  handleAuth(event: string, userId: string | null): void {
    if ((event !== "SIGNED_IN" && event !== "TOKEN_REFRESHED") || userId !== this.options.ownerId) return;
    for (const doc of this.docs.values()) {
      if (doc.dirtySince === null) continue;
      if (doc.status === "auth-required") this.setStatus(doc, "pending");
      void this.sync(doc);
    }
    for (const entry of this.rows.values()) {
      if (entry.status === "auth-required") this.setRowStatus(entry, "pending");
      if (!entry.rejected) void this.sendRow(entry);
    }
    void this.flushEvents();
  }

  async insertRow(table: string, id: string, row: Record<string, unknown>, after: DocRef | null = null): Promise<void> {
    const key = keyOf(table, id);
    if (this.rows.has(key)) return;
    const entry: RowEntry = {
      table,
      id,
      owner_id: this.options.ownerId,
      row,
      after,
      queued_at: this.now(),
      attempts: 0,
      last_error: null,
      rejected: false,
      status: "pending",
      reason: null,
      localStoreFailed: false,
      timer: null,
      inflight: false,
    };
    this.rows.set(key, entry);
    try {
      await this.options.store.putRow(this.recordOf(entry));
    } catch {
      entry.localStoreFailed = true;
      this.setRowStatus(entry, "no-local-store");
    }
    void this.sendRow(entry);
  }

  async openRows(table: string): Promise<RowView[]> {
    let stored: PendingRow[] = [];
    try {
      stored = await this.options.store.listRows(table);
    } catch {
      stored = [];
    }
    for (const record of stored) {
      if (record.owner_id !== this.options.ownerId || this.rows.has(keyOf(table, record.id))) continue;
      const entry: RowEntry = {
        ...record,
        status: record.rejected ? "rejected" : "pending",
        reason: record.rejected ? record.last_error : null,
        localStoreFailed: false,
          timer: null,
        inflight: false,
      };
      this.rows.set(keyOf(table, record.id), entry);
      if (!entry.rejected) void this.sendRow(entry);
    }
    return [...this.rows.values()].filter((entry) => entry.table === table).map((entry) => this.viewOf(entry));
  }

  subscribeRows(table: string, listener: RowListener): () => void {
    const set = this.rowListeners.get(table) ?? new Set<RowListener>();
    set.add(listener);
    this.rowListeners.set(table, set);
    return () => set.delete(listener);
  }

  async discardRow(table: string, id: string): Promise<void> {
    const entry = this.rows.get(keyOf(table, id));
    if (!entry?.rejected) return;
    this.rows.delete(keyOf(table, id));
    await this.options.store.removeRow(table, id).catch(() => undefined);
  }

  private recordOf(entry: RowEntry): PendingRow {
    return {
      table: entry.table,
      id: entry.id,
      owner_id: entry.owner_id,
      row: entry.row,
      after: entry.after,
      queued_at: entry.queued_at,
      attempts: entry.attempts,
      last_error: entry.last_error,
      rejected: entry.rejected,
    };
  }

  private viewOf(entry: RowEntry): RowView {
    return {
      id: entry.id,
      row: entry.row,
      status: { status: entry.status, reason: entry.reason, localStoreFailed: entry.localStoreFailed },
    };
  }

  private setRowStatus(entry: RowEntry, status: SyncStatus, reason: string | null = null): void {
    entry.status = entry.localStoreFailed && status !== "synced" && status !== "rejected" ? "no-local-store" : status;
    entry.reason = reason;
    const { status: next } = this.viewOf(entry);
    for (const listener of this.rowListeners.get(entry.table) ?? []) listener(entry.id, next);
  }

  private async persistRow(entry: RowEntry): Promise<void> {
    await this.options.store.putRow(this.recordOf(entry)).catch(() => undefined);
  }

  private async waitingOnParent(entry: RowEntry): Promise<boolean> {
    if (!entry.after) return false;
    const key = keyOf(entry.after.table, entry.after.id);
    const parent = this.docs.get(key);
    if (parent) return parent.dirtySince !== null;
    try {
      const draft = await this.options.store.get(entry.after.table, entry.after.id);
      return draft !== undefined && !this.discarded.has(key);
    } catch {
      return false;
    }
  }

  private releaseRows(parent: DocRef): void {
    for (const entry of this.rows.values()) {
      if (entry.after?.table === parent.table && entry.after.id === parent.id && !entry.rejected) void this.sendRow(entry);
    }
  }

  private async sendRow(entry: RowEntry): Promise<void> {
    if (entry.inflight || entry.rejected) return;
    if (entry.timer !== null) clearTimeout(entry.timer);
    entry.timer = null;
    entry.inflight = true;
    let persist = false;
    try {
      if (await this.waitingOnParent(entry)) {
        this.setRowStatus(entry, "pending");
        return;
      }
      const response = await this.authed((signal) =>
        this.options.transport.insertRow({ table: entry.table, id: entry.id, row: entry.row }, signal),
      );
      if (response.status === "ok") {
        this.rows.delete(keyOf(entry.table, entry.id));
        await this.options.store.removeRow(entry.table, entry.id).catch(() => undefined);
        this.setRowStatus(entry, "synced");
        return;
      }
      entry.attempts += 1;
      entry.rejected = true;
      entry.last_error = response.reason;
      this.setRowStatus(entry, "rejected", response.reason);
      persist = true;
    } catch (error) {
      const failure = error instanceof TransportError ? error : new TransportError("network");
      entry.attempts += 1;
      entry.last_error = failure.failure;
      if (failure.failure === "auth") {
        this.setRowStatus(entry, "auth-required");
      } else {
        this.setRowStatus(entry, "local-only");
        entry.timer = setTimeout(() => {
          entry.timer = null;
          void this.sendRow(entry);
        }, backoffDelay(entry.attempts, this.random));
      }
      persist = true;
    } finally {
      entry.inflight = false;
    }
    if (persist) await this.persistRow(entry);
  }

  private blankDoc(table: string, id: string, schemaVersion: number, baseVersion: number, baseBody: unknown): Doc {
    return {
      table,
      id,
      schemaVersion,
      baseVersion,
      baseBody,
      body: baseBody,
      localSeq: 0,
      dirtySince: null,
      firstCommitAt: null,
      attempts: 0,
      lastError: null,
      spell: null,
      staleLogged: false,
      status: "synced",
      reason: null,
      localStoreFailed: false,
      timer: null,
      timerKind: null,
      inflight: false,
      again: false,
      running: null,
      conflict: null,
    };
  }

  private docFrom(draft: Draft): Doc {
    return {
      ...this.blankDoc(draft.table, draft.id, draft.schema_version, draft.base_version, draft.base_body),
      body: draft.body,
      localSeq: draft.local_seq,
      dirtySince: draft.dirty_since,
      firstCommitAt: this.now(),
      attempts: draft.attempts,
      lastError: draft.last_error,
      spell: draft.spell,
      staleLogged: draft.stale_logged === true,
    };
  }

  private draftOf(doc: Doc): Draft {
    return {
      table: doc.table,
      id: doc.id,
      owner_id: this.options.ownerId,
      base_version: doc.baseVersion,
      base_body: doc.baseBody,
      body: doc.body,
      schema_version: doc.schemaVersion,
      local_seq: doc.localSeq,
      dirty_since: doc.dirtySince ?? this.now(),
      attempts: doc.attempts,
      last_error: doc.lastError,
      spell: doc.spell,
      ...(doc.staleLogged ? { stale_logged: true } : {}),
    };
  }

  private gone(doc: DocRef): boolean {
    return this.discarded.has(keyOf(doc.table, doc.id));
  }

  private notify(doc: DocRef): void {
    const status = this.status(doc.table, doc.id);
    for (const listener of this.listeners.get(keyOf(doc.table, doc.id)) ?? []) listener(status);
  }

  private setStatus(doc: Doc, status: SyncStatus, reason: string | null = null): void {
    if (this.gone(doc)) return;
    doc.status = doc.localStoreFailed && status !== "synced" && status !== "rejected" ? "no-local-store" : status;
    doc.reason = reason;
    this.notify(doc);
  }

  private async localStoreFailed(doc: Doc, error: unknown): Promise<void> {
    if (!doc.localStoreFailed) {
      doc.localStoreFailed = true;
      await this.emit("local_store_failed", doc, { error: error instanceof Error ? error.name : "Error" });
    }
    this.setStatus(doc, "no-local-store");
  }

  private clearTimer(doc: Doc): void {
    if (doc.timer !== null) clearTimeout(doc.timer);
    doc.timer = null;
    doc.timerKind = null;
  }

  private schedule(doc: Doc, delay?: number): void {
    if (this.gone(doc) || doc.timerKind === "retry" || doc.status === "auth-required") return;
    const now = this.now();
    const first = doc.firstCommitAt ?? now;
    const wait = delay ?? Math.max(0, Math.min(now + SYNC_DELAY_MS, first + SYNC_MAX_WAIT_MS) - now);
    this.clearTimer(doc);
    doc.timerKind = "commit";
    doc.timer = setTimeout(() => {
      doc.timer = null;
      doc.timerKind = null;
      void this.sync(doc);
    }, wait);
  }

  private sync(doc: Doc): Promise<void> {
    if (this.gone(doc)) return Promise.resolve();
    if (doc.inflight) {
      doc.again = true;
      return doc.running ?? Promise.resolve();
    }
    const run = this.runSync(doc);
    doc.running = run;
    void run.finally(() => {
      if (doc.running === run) doc.running = null;
    });
    return run;
  }

  private async runSync(doc: Doc): Promise<void> {
    this.clearTimer(doc);
    doc.inflight = true;
    doc.firstCommitAt = null;
    try {
      await this.attempt(doc);
    } finally {
      doc.inflight = false;
      if (doc.again) {
        doc.again = false;
        if (doc.dirtySince !== null && doc.status !== "auth-required" && doc.status !== "rejected") void this.sync(doc);
      }
    }
  }

  private async request(doc: Doc, expectedVersion: number, body: unknown, overwrite: boolean): Promise<SaveResponse> {
    return this.authed((signal) =>
      this.options.transport.save(
        {
          table: doc.table,
          id: doc.id,
          expectedVersion,
          schemaVersion: doc.schemaVersion,
          body,
          overwriteReason: overwrite ? "conflict" : null,
        },
        signal,
      ),
    );
  }

  private async authed<T>(work: (signal: AbortSignal) => Promise<T>): Promise<T> {
    const send = () => this.withTimeout(work);
    await this.assertOwner();
    try {
      return await send();
    } catch (error) {
      if (!(error instanceof TransportError) || error.failure !== "auth") throw error;
      if (!(await this.options.transport.refreshSession().catch(() => false))) throw error;
      await this.assertOwner();
      return send();
    }
  }

  private async assertOwner(): Promise<void> {
    const current = await this.options.transport.currentUserId().catch(() => null);
    if (current !== this.options.ownerId) throw new TransportError("auth");
  }

  private async withTimeout<T>(work: (signal: AbortSignal) => Promise<T>): Promise<T> {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        controller.abort();
        reject(new TransportError("timeout"));
      }, REQUEST_TIMEOUT_MS);
    });
    try {
      return await Promise.race([work(controller.signal), timeout]);
    } catch (error) {
      throw error instanceof TransportError ? error : new TransportError("network");
    } finally {
      clearTimeout(timer);
    }
  }

  private async attempt(doc: Doc): Promise<void> {
    const seq = doc.localSeq;
    const body = doc.body;
    let expected = doc.baseVersion;
    let overwrite = false;
    let overwritten: { body: unknown; version: number } | null = null;
    for (;;) {
      let response: SaveResponse;
      try {
        response = await this.request(doc, expected, body, overwrite);
      } catch (error) {
        if (this.gone(doc)) return;
        await this.failed(doc, error instanceof TransportError ? error : new TransportError("network"));
        return;
      }
      if (this.gone(doc)) return;
      if (response.status === "ok") {
        if (overwritten) doc.conflict = overwritten;
        await this.succeeded(doc, response.version, body, seq);
        return;
      }
      if (response.status === "rejected") {
        if (response.reason === DELETED_REASON) {
          await this.discard(doc.table, doc.id);
          this.notify(doc);
        } else await this.rejected(doc, response.reason);
        return;
      }
      if (overwrite) {
        await this.failed(doc, new TransportError("server"));
        return;
      }
      await this.emit("save_conflict", doc, { server_version: response.version, local_version: doc.baseVersion });
      expected = response.version;
      overwritten = { body: response.serverBody, version: response.version };
      overwrite = true;
    }
  }

  private async succeeded(doc: Doc, version: number, body: unknown, seq: number): Promise<void> {
    doc.baseVersion = version;
    doc.baseBody = body;
    const attempts = doc.attempts;
    doc.attempts = 0;
    doc.lastError = null;
    const spell = doc.spell;
    doc.spell = null;
    if (spell?.failed_logged) {
      await this.emit("save_recovered", doc, {
        failure_id: spell.failure_id,
        duration_ms: this.now() - spell.started_at,
        attempts,
      });
    }
    if (doc.localSeq === seq) {
      doc.dirtySince = null;
      doc.staleLogged = false;
      try {
        await this.options.store.remove(doc.table, doc.id);
      } catch {
        // the next successful save of this document removes it
      }
    }
    if (doc.localSeq === seq) {
      this.setStatus(doc, "synced");
      this.releaseRows(doc);
    } else {
      await this.persist(doc);
      this.setStatus(doc, "pending");
      this.schedule(doc);
    }
    void this.flushEvents();
  }

  private async persist(doc: Doc): Promise<void> {
    if (this.gone(doc) || doc.dirtySince === null) return;
    try {
      await this.options.store.put(this.draftOf(doc));
    } catch {
      // the draft written at commit time stays in place
    }
  }

  private startSpell(doc: Doc): Spell {
    doc.spell ??= { failure_id: this.uuid(), started_at: this.now(), failed_logged: false, rejected_logged: false };
    return doc.spell;
  }

  private async failed(doc: Doc, error: TransportError): Promise<void> {
    doc.attempts += 1;
    doc.lastError = error.failure;
    const fresh = !doc.spell?.failed_logged;
    const spell = this.startSpell(doc);
    spell.failed_logged = true;
    this.clearTimer(doc);
    if (error.failure === "auth") {
      this.setStatus(doc, "auth-required");
    } else {
      this.setStatus(doc, "local-only");
      doc.timerKind = "retry";
      doc.timer = setTimeout(() => {
        doc.timer = null;
        doc.timerKind = null;
        void this.sync(doc);
      }, backoffDelay(doc.attempts, this.random));
    }
    if (fresh) {
      await this.emit("save_failed", doc, {
        failure_id: spell.failure_id,
        reason_class: error.failure as FailureClass,
        http_status: error.httpStatus,
      });
    }
    await this.persist(doc);
  }

  private async rejected(doc: Doc, reason: string): Promise<void> {
    doc.attempts += 1;
    doc.lastError = reason;
    const spell = this.startSpell(doc);
    const fresh = !spell.rejected_logged;
    spell.rejected_logged = true;
    this.clearTimer(doc);
    this.setStatus(doc, "rejected", reason);
    if (fresh) await this.emit("save_rejected", doc, { failure_id: spell.failure_id, reason });
    await this.persist(doc);
  }

  endSession(table: string, id: string): void {
    const key = keyOf(table, id);
    const session = this.sessions.get(key);
    if (!session) return;
    this.sessions.delete(key);
    this.enqueue(async () => {
      await this.options.store.removeSession(table, id);
      await this.emitSession(session);
    });
  }

  private enqueue(work: () => Promise<void>): void {
    this.telemetry = this.telemetry.then(work).catch(() => undefined);
  }

  private async loadSession(table: string, id: string): Promise<void> {
    if (table !== "recipe" || this.sessions.has(keyOf(table, id))) return;
    try {
      const stored = await this.options.store.getSession(table, id);
      if (stored && !this.sessions.has(keyOf(table, id))) this.sessions.set(keyOf(table, id), stored);
    } catch {
      // tracking continues in memory
    }
  }

  private trackEdit(doc: Doc, now: number): void {
    if (doc.table !== "recipe") return;
    const key = keyOf(doc.table, doc.id);
    const previous = this.sessions.get(key);
    const continued = previous !== undefined && now - previous.last_edit_at <= SESSION_GAP_MS;
    const session: EditSession =
      previous && continued
        ? { ...previous, last_edit_at: now, edits: previous.edits + 1 }
        : { table: doc.table, id: doc.id, started_at: now, last_edit_at: now, edits: 1 };
    this.sessions.set(key, session);
    this.enqueue(async () => {
      if (previous && !continued) await this.emitSession(previous);
      await this.options.store.putSession(session).catch(() => undefined);
    });
  }

  private emitSession(session: EditSession): Promise<void> {
    return this.emit("entry_session", session, {
      started_at: new Date(session.started_at).toISOString(),
      ended_at: new Date(session.last_edit_at).toISOString(),
      edits: session.edits,
    });
  }

  private async checkStale(): Promise<void> {
    if (this.staleChecked) return;
    this.staleChecked = true;
    try {
      const drafts = await this.options.store.listDrafts();
      for (const draft of drafts) {
        if (draft.owner_id !== this.options.ownerId || draft.stale_logged === true) continue;
        const open = this.docs.get(keyOf(draft.table, draft.id));
        if (open && (open.dirtySince === null || open.staleLogged)) continue;
        const dirtySince = open?.dirtySince ?? draft.dirty_since;
        const age = this.now() - dirtySince;
        if (age <= STALE_DRAFT_MS) continue;
        if (this.gone(draft)) continue;
        try {
          if (open) {
            open.staleLogged = true;
            await this.options.store.put(this.draftOf(open));
          } else {
            await this.options.store.put({ ...draft, stale_logged: true });
          }
        } catch {
          continue;
        }
        await this.emit("draft_stale", draft, {
          age_ms: age,
          reason_class: staleReason(open ? open.lastError : draft.last_error),
        });
      }
    } catch {
      // a warning only
    }
  }

  recordEvent(kind: EventKind, subject: DocRef | null, payload: Record<string, unknown> = {}): Promise<void> {
    return this.emit(kind, subject, payload);
  }

  private async emit(kind: EventKind, doc: Pick<Doc, "table" | "id"> | null, payload: Record<string, unknown>): Promise<void> {
    const event: OutboxEvent = {
      id: this.uuid(),
      kind,
      subject_table: doc?.table ?? null,
      subject_id: doc?.id ?? null,
      payload,
      occurred_at: new Date(this.now()).toISOString(),
    };
    try {
      await this.options.store.putEvent(event);
    } catch {
      this.memoryEvents.push(event);
    }
    void this.flushEvents();
  }

  private async flushEvents(): Promise<void> {
    if (this.flushing) {
      this.flushAgain = true;
      return;
    }
    this.flushing = true;
    try {
      do {
        this.flushAgain = false;
        let stored: OutboxEvent[] = [];
        try {
          stored = await this.options.store.listEvents();
        } catch {
          stored = [];
        }
        const events = [...new Map([...stored, ...this.memoryEvents].map((event) => [event.id, event])).values()];
        if (events.length === 0) continue;
        try {
          await this.assertOwner();
          await this.withTimeout((signal) => this.options.transport.sendEvents(events, signal));
        } catch {
          return;
        }
        const sent = new Set(events.map((event) => event.id));
        for (let i = this.memoryEvents.length - 1; i >= 0; i--) if (sent.has(this.memoryEvents[i].id)) this.memoryEvents.splice(i, 1);
        await this.options.store.removeEvents([...sent]).catch(() => undefined);
      } while (this.flushAgain);
    } finally {
      this.flushing = false;
    }
  }
}
