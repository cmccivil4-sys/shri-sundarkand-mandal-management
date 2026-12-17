# Security Summary

**Reviewed Files**: 9
**Issues Resolved**: 6

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Vulnerable Spreadsheet Dependency | `package.json`, `src/services/exportService.ts`, `src/pages/Reports.tsx` | 21 (`package.json`) | `xlsx@0.18.5` had High advisories for prototype modification and regular-expression CPU exhaustion, and had no non-vulnerable upstream version. | High | Fixed | Removed `xlsx` and added `src/utils/xlsxExport.ts` built on pinned `JSZip@^3.10.2` to generate UTF-8 OOXML `.xlsx` workbooks directly for all Excel exports with XML entity escaping and no spreadsheet parsing surface. |
| Vulnerable Router Dependency | `package.json` | 20 | `react-router-dom@6.30.6` pulled `react-router@6.30.6` with High and Moderate advisories (request/open-redirect/CSRF and matching issues). | High | Fixed | Upgraded `react-router-dom` to `^7.18.8` and regenerated `bun.lock`. |
| Vulnerable Dev Bundler & Esbuild | `package.json` | 32 | `vite@5.4.21` and transitive `esbuild@0.21.5` had Critical, High, Moderate, and Low advisories affecting the dev server and bundler. | Critical | Fixed | Upgraded `vite` to `^6.4.6` (which also updates transitive `esbuild` beyond `0.24.2`). |
| Unpinned Archive Dependency | `package.json` | 16 | `jszip` used the wildcard `*` range, risking unvetted breaking or vulnerable versions on install. | Medium | Fixed | Pinned `jszip` to `^3.10.2` in `package.json` and `bun.lock`. |
| Permissive Edge Function CORS Fallback | `supabase/functions/manage-user-accounts/index.ts` | 8-63 | When the `ALLOWED_ORIGINS` environment variable was missing, any `http://` or `https://` `Origin` header was reflected in `Access-Control-Allow-Origin`. | Medium | Fixed | Replaced the permissive fallback with strict `URL` origin normalization against `ALLOWED_ORIGINS`, failing closed when unset and returning HTTP `403` for any unrecognized `Origin` on `OPTIONS` and `POST`. |
| Missing Content-Security-Policy Header | `netlify.toml`, `vercel.json` | 17 (`netlify.toml`), 11 (`vercel.json`) | Production hosting configs lacked a `Content-Security-Policy` header alongside existing framing and MIME-sniffing protections. | Medium | Fixed | Added an identical strict `Content-Security-Policy` across both hosting configs (`script-src 'self'`, `object-src 'none'`, `frame-ancestors 'none'`, scoped `https://*.supabase.co` and `wss://*.supabase.co` connections, `data:`/`blob:` images for PDF/receipts, and bundled/Google Devanagari fonts). |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| Dependency Lockfile Audit | `bun.lock`, `package.json` | `bun audit` verified 233 installed packages with 0 vulnerabilities. |
| Client Secret Hygiene | `.env.example`, `src/lib/supabase.ts` | Only public `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` are exposed to the browser; `ALLOWED_ORIGINS` and `SUPABASE_SERVICE_ROLE_KEY` remain server-only Edge Function secrets. |
| Safe React DOM Rendering | `src/**` | No `dangerouslySetInnerHTML`, `innerHTML`, `outerHTML`, `document.write`, `eval`, or `new Function` sinks exist in application source code. |
| Edge Function Auth & Role Enforcement | `supabase/functions/manage-user-accounts/index.ts` | Every `POST` validates the Bearer JWT via Supabase Auth and verifies an active `admin` or `sub_admin` role in `mandal_members` before returning account data or performing account deletion. |

## PoC Verification

### 1. Edge Function CORS Arbitrary Origin Rejection

#### Summary
| Field | Value |
|---|---|
| Issue Type | Permissive Cross-Origin Reflection |
| Impact | Medium |
| Affected File | `supabase/functions/manage-user-accounts/index.ts:27-63` |
| Test Scenario | `OPTIONS` / `POST` request with `Origin: https://evil-attacker.example` when `ALLOWED_ORIGINS` is unset or contains only the Mandal app origin |

#### How It Was Fixed
Removed the regex fallback that reflected arbitrary `http(s)://` origins when `ALLOWED_ORIGINS` was blank, and rejected unrecognized origins before preflight/handler execution.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Request arrives at `Deno.serve` (`index.ts:57`) with `Origin: https://evil-attacker.example` | Enters `resolveCorsState(req)` |
| 2 | `normalizeOrigin` extracts `https://evil-attacker.example` and checks `allowlist.has(normalizedOrigin)` (`index.ts:35-36`) | `originAllowed` evaluates to `false` (empty or mismatching allowlist) |
| 3 | `if (originHeaderPresent && !originAllowed)` executes at `index.ts:61-63` | **Blocked with HTTP 403 (`Origin not allowed.`) and no `Access-Control-Allow-Origin` header** |

#### Conclusion
**Fix Verified** - Untrusted third-party origins and misconfigured deployments without `ALLOWED_ORIGINS` cannot receive permissive CORS headers from `manage-user-accounts`.

### 2. Spreadsheet XML / Malicious Sheet-Name Injection Prevention

#### Summary
| Field | Value |
|---|---|
| Issue Type | Vulnerable Spreadsheet Library & Unescaped OOXML Serialization |
| Impact | High |
| Affected File | `src/utils/xlsxExport.ts:13-78` |
| Test Scenario | Workbook export containing `<script>alert("xss")</script> & 'quote'` cell text and `सारांश [2026]/Test?` sheet name |

#### How It Was Fixed
Replaced `xlsx@0.18.5` completely with `generateXlsxUint8Array` backed by pinned `jszip@^3.10.2`, sanitizing sheet names and escaping all XML control/special characters into `inlineStr` cells.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Sheet array passes into `generateXlsxUint8Array` (`xlsxExport.ts:101`) | Enters `sanitizeSheetNames` & `buildWorksheetXml` |
| 2 | `sanitizeSheetNames` strips `[\\/*?:[]]` and caps length at 31 characters (`xlsxExport.ts:37-49`) | Valid unique worksheet names generated |
| 3 | `escapeXml` strips control chars and escapes `< > & " '` (`xlsxExport.ts:13-21, 75-77`) | **Handled Safely (`&lt;script&gt;...`, valid `.xlsx` ZIP verified via `JSZip.loadAsync`)** |

#### Conclusion
**Fix Verified** - Removing `xlsx` eliminates both High-severity advisories and guarantees Excel reports preserve Marathi text without XML structural injection.

### 3. Strict Script Content-Security-Policy Enforcement

#### Summary
| Field | Value |
|---|---|
| Issue Type | Missing Content-Security-Policy Header |
| Impact | Medium |
| Affected File | `netlify.toml:17`, `vercel.json:11` |
| Test Scenario | Attacker-injected inline `<script>` or third-party `<script src="https://evil.example/a.js">` in hosted app HTML |

#### How It Was Fixed
Added an identical `Content-Security-Policy` header across both Netlify and Vercel hosting rules restricting `script-src` to `'self'`, `object-src` to `'none'`, and `frame-ancestors` to `'none'`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Browser receives HTTP response headers from Netlify (`netlify.toml:10-17`) or Vercel (`vercel.json:4-13`) | CSP header applied to document |
| 2 | Browser checks `script-src 'self'` and `object-src 'none'` | Inline script and external domain script blocked by browser policy |
| 3 | First-party Vite JS bundles (`'self'`), Supabase calls (`https://*.supabase.co`, `wss://*.supabase.co`), Google Fonts, and PDF Canvas `data:` images remain allowed | **Blocked malicious scripts; app features unaffected** |

#### Conclusion
**Fix Verified** - Both deployment manifests enforce strict script isolation while preserving all application functionality.
