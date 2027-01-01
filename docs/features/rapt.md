# RAPT Pill

A RAPT "Custom" data stream posts each reading to `POST /api/rapt`; the batch page shows gravity and temperature as rows and charts.

**Set up.** `/account` → RAPT Pill → "Connect RAPT Pill" makes a random key in the browser, stores its SHA-256 in `rapt_link` (one per user) and shows the URL, the `x-rapt-key` header and the payload once. The user copies them into the RAPT portal (My Integrations → Create Stream → Custom).

**Payload.** `{"device":"@device_name","gravity":@gravity,"temperature":@temperature}`. Gravity above 500 is read as points (1048 = 1.048), because RAPT does not document the format. Placeholder names come from a third-party guide and are **not yet verified** against a real stream.

**Ingest.** The endpoint holds no service-role key: it calls `ingest_rapt_reading` (`security definer`, callable by `anon`) with the key. The reading goes to the newest `fermenting`, unarchived batch as a `reading` with `source = 'rapt'` and no OG/FG role, so measured OG, FG and ABV are unchanged. A second reading from the same device within 10 minutes is skipped. `last_seen_at` and `last_result` on the link show on `/account`.

**Charts.** `app/batches/[id]/reading-chart.tsx`: one line chart each for gravity and temperature once there are two values; the readings list is the table view. Plotted values are measured, none are computed.

Tests: `lib/rapt/*.test.ts`, `app/api/rapt/route.test.ts`, `supabase/tests/database/19-rapt.test.sql`.
