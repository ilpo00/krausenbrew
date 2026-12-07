# Security headers

Security headers (#106): every response carries a CSP, `X-Content-Type-Options`, `Referrer-Policy` and `Permissions-Policy` from `securityHeaders` in `lib/security/headers.ts`, served by `headers()` in `next.config.ts` (the Supabase origin comes from `NEXT_PUBLIC_SUPABASE_URL` at build/start). The CSP allows `'unsafe-inline'` for scripts and styles and never `unsafe-eval`; no nonces, HSTS or report-uri (`docs/review-later.md` row 141). Tests: `lib/security/headers.test.ts`; `e2e/security-headers.spec.ts` needs no secrets.
