# Service Level Objectives (SLOs) and Error Budget

**Status: PROPOSED — monitoring and alerting are not yet connected.**  
These targets are policy proposals, not measured availability claims or an active service guarantee. Do not report an SLO as met until the measurement source has been configured and validated.

## Scope

The production Shri Sundarkand Mandal application depends on Supabase Auth, PostgREST/RPC, PostgreSQL, and Supabase Storage. The Android APK is a client; a successful APK build does not prove backend availability.

## Proposed objectives

| Service indicator | Proposed objective | Measurement |
|---|---:|---|
| Authentication availability | 99.9% over a rolling 30 days | Eligible Auth requests that complete without a service-side 5xx or timeout |
| Core API availability | 99.9% over a rolling 30 days | Eligible authenticated REST/RPC requests that complete without a service-side 5xx or timeout |
| Core API latency | 95% of eligible requests under 1,000 ms | Server-observed request duration |
| Financial write integrity | 100% of accepted writes acknowledged by the server | Server-confirmed transaction writes; client-only/local writes do not count as successful |

Exclude expected user and authorization errors (for example invalid input, expired sessions, 401 and 403) from availability failures. Track rate-limit responses and abuse blocks separately so bot mitigation does not distort the availability SLI. Include server-side 5xx responses and service timeouts as failures.

## Error budget

For a 99.9% time-based availability objective over a 30-day window, the theoretical error budget is **43 minutes 12 seconds**. For request-based SLIs, the budget is **0.1% of eligible requests**, not a fixed number of minutes.

Calculate request-based budget consumption as:

`(failed eligible requests / total eligible requests) / 0.001`

A value of 1.0 means the full budget has been consumed.

## Response policy

- At 25% budget consumed: review the incident trend and recent deployments.
- At 50%: require a documented risk review before non-critical releases.
- At 75%: prioritize reliability fixes; defer optional security/product changes that increase operational risk.
- At 100%: pause non-emergency releases until the service owner approves a recovery plan.
- Any suspected data loss, unauthorized access, or financial-record integrity incident bypasses the budget thresholds and requires immediate incident handling.

## Required monitoring setup before activation

1. Configure an external HTTPS uptime monitor for the production application entry point once its stable public domain is confirmed.
2. Configure separate health checks for the production Supabase Auth endpoint and a harmless read-only API/RPC check. Never use a financial write as a synthetic probe.
3. Export or periodically collect Supabase Auth, API, database, and Storage request/error/latency metrics.
4. Store at least 30 days of SLI data and create alert destinations owned by the Mandal administrators.
5. Validate alert delivery with a controlled test and document who acknowledges incidents.

## Current limitations

- No Sentry, OpenTelemetry, or equivalent application telemetry integration was found during the repository review.
- No external uptime monitor or alert destination is configured in this repository.
- No historical request/latency dataset was available to calculate a real baseline.
- The app's stable public web domain and production monitoring destination still need confirmation.

Until those gaps are closed, treat these objectives as a proposed operating standard only. Do not publish uptime percentages or claim the error budget is being tracked.
