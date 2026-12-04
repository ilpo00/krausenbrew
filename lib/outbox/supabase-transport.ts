import type { SupabaseClient } from "@supabase/supabase-js";
import { TransportError, type SaveRequest, type SaveResponse, type Transport } from "./types";

type Failure = { status: number; message: string; code?: string };

function classify({ status, message, code }: Failure): TransportError | SaveResponse {
  if (status === 401 || code === "PGRST301") return new TransportError("auth", 401);
  if (!status) return new TransportError("network");
  if (status >= 500 || status === 408 || status === 429) return new TransportError("server", status);
  return { status: "rejected", reason: message };
}

function asError(result: TransportError | SaveResponse): TransportError {
  return result instanceof TransportError ? result : new TransportError("server");
}

function parse(data: unknown): SaveResponse {
  const result = data as { status?: string; version?: number; server_body?: unknown; reason?: string } | null;
  if (result?.status === "ok" && typeof result.version === "number") return { status: "ok", version: result.version };
  if (result?.status === "conflict" && typeof result.version === "number") {
    return { status: "conflict", version: result.version, serverBody: result.server_body };
  }
  if (result?.status === "rejected") return { status: "rejected", reason: String(result.reason ?? "rejected") };
  throw new TransportError("server");
}

export function supabaseTransport(supabase: SupabaseClient): Transport {
  return {
    async save(request: SaveRequest, signal) {
      const { data, error, status } = await supabase
        .rpc("save_document", {
          p_table: request.table,
          p_id: request.id,
          p_expected_version: request.expectedVersion,
          p_schema_version: request.schemaVersion,
          p_body: request.body,
          p_overwrite_reason: request.overwriteReason,
        })
        .abortSignal(signal);
      if (error) {
        const failure = classify({ status, message: error.message, code: error.code });
        if (failure instanceof TransportError) throw failure;
        return failure;
      }
      return parse(data);
    },
    async sendEvents(events, signal) {
      const { error, status } = await supabase
        .from("client_event")
        .upsert(events, { onConflict: "id", ignoreDuplicates: true })
        .abortSignal(signal);
      if (error) throw asError(classify({ status, message: error.message, code: error.code }));
    },
    async currentUserId() {
      const { data } = await supabase.auth.getSession();
      return data.session?.user.id ?? null;
    },
    async refreshSession() {
      const { data, error } = await supabase.auth.refreshSession();
      return !error && data.session !== null;
    },
  };
}
