import { createClient } from "@supabase/supabase-js";
import { MAX_BODY, parsePayload } from "../../../lib/rapt/payload";
import { getSupabaseEnv } from "../../../lib/supabase/env";

const reply = (status: number, result: string) => Response.json({ result }, { status });

export async function POST(request: Request) {
  const env = getSupabaseEnv();
  if (!env) return reply(503, "unavailable");
  const key = request.headers.get("x-rapt-key");
  if (!key) return reply(401, "unknown_key");
  if (Number(request.headers.get("content-length") ?? 0) > MAX_BODY) return reply(413, "too_large");
  const text = await request.text();
  if (text.length > MAX_BODY) return reply(413, "too_large");
  const reading = parsePayload(text);
  if (!reading) return reply(400, "bad_payload");

  const supabase = createClient(env.url, env.anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await supabase.rpc("ingest_rapt_reading", {
    p_key: key,
    p_gravity: reading.gravity,
    p_temperature: reading.temperature,
    p_device: reading.device,
  });
  if (error) return reply(502, "failed");
  return reply(data === "unknown_key" ? 401 : 200, String(data));
}
