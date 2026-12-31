# BC-015 — bounded public simulator and external live entry

Status: implementation in progress; no public deployment acceptance.
Single-click revision baseline: PR #18 merge `0d7001339c0db34dc41656fab36d6923299dfc68`.

## Scope and authority

Reuse BC-012 preset dialogue and BC-006 synthetic operations with the deterministic
simulator only. No model calls, provider selection, real tools, owner controls or
host administration. Personal/local entry points retain their contracts.
Operational design and deployment acceptance belong to the separate deployment
project; this public contract contains only reusable application behavior.

The new explicit external-entry configuration extends BC-013; recorded-only still
makes no backend requests. External-entry keeps recorded playback independent and
opens the interactive UI on its own HTTPS origin. Sessions/commands stay same-origin.

## Direct workspace entry

The single explicit «Живой режим» action navigates the current tab to the
simulator workspace. Keep browser Back, the root chooser and recorded replay.
The site submits only a fresh random UUIDv4 as a form POST to `/enter`.
This is a document navigation. It grants no API access and selects no preset.
Require the exact site Origin, runtime Host and user-activated top-level
navigation metadata. Missing activation can only open a read-only landing.
Reject malformed input. Never trust a URL, referrer or forwarded header as intent.

The public simulator alone may mark the first document for a click. Retain up
to 512 IDs for the bounded process lifetime, without eviction. Duplicates and
capacity exhaustion fall back to ordinary `/#live` entry. Do not set cookies,
bootstrap or prepare in this handler. Return no-store and no CORS grant.
The marker is transient, consumed once on a fresh document navigation and
removed before config loading. Replace the history entry with `/#live`.
This is a UX signal, not authentication or protection against automated clients.

Only live-enabled mode can use that signal. Under the session bootstrap lock,
read owned work first, including existing reservations and terminal results.
Otherwise check simulator availability, bootstrap only if necessary and issue
one normal same-origin prepare command subject to server admission and existing
command idempotency. Preserve all operator confirmations. No automatic retries
after rejected or ambiguous delivery. Direct links, reload, history, polling and
reconnection only read and restore. Ordinary manual start remains available
on direct visits when eligible. Keep the recorded example reachable on errors.

## Availability presentation

Configuration is fixed per page load, fails closed, and contains no credentials.
An HTTPS origin (no userinfo, query, fragment or path) identifies the public entry.
Only GET /public/status is probed with credentials omitted, no redirects/cache.
Timeout includes body decoding: 4 seconds. No overlapping probes. Normal delay
after completion is 15 seconds. Three consecutive failures establish unavailable;
the first two preserve the last confirmed state. Unknown starts unavailable.
Two consecutive successful replies restore availability after unknown/offline.
Explicit server unavailable applies immediately; busy is distinct from offline.
Failure backoff is 15/30/60 seconds, capped at 60. Hidden tabs suspend new probes;
returning resumes one probe. Unmount cancels work and ignores late results.
These delays follow the first, second and third-or-later consecutive failures,
independently of the three-failure availability threshold. Any valid successful
status reply resets failure backoff; the normal next delay is again 15 seconds.
No response changes replay selection, navigation, session or runtime state.
The status can become stale between check and click; availability is advisory.

In the workspace an anonymous session lookup can return SESSION_REQUIRED on
every poll. Keep the last confirmed presentation while the status read is
pending. Only an actual read failure marks the connection lost. Keep the
simulator label and stable progress visible until preparation settles. Allow
preset selection only when the simulator is ready. Never send a preset from
navigation, recovery or a readiness change.

## Public simulator boundary

Separate opt-in factory/launcher, loopback listener behind an HTTPS transport.
Exact public Host/Origin, Secure HttpOnly host-only SameSite=Strict cookie at /api.
Existing POST shape, schemas, ownership, idempotency and confirmation remain required.
Forwarded headers never determine identity/origin/authorization. Local profile
continues rejecting forwarded headers. No public admin routes or provider injection.
Only status permits CORS for the exact configured static-site Origin without credentials.
The form navigation above is the sole separate cross-origin document POST.
All session/command CORS remains forbidden. Status contains only availability and
the simulator label, no session or station details. No wildcard CORS.

Finite PoC defaults: one slot, 20 preparations per process, 1-hour admission window,
16 retained sessions per process, 8 runs per session and 512 command records per
session; existing bounded dialogue, step/confirmation limits remain. Request
bodies <=16 KiB and 5-second read deadline.
The 16-session cap is shared by the simulator process's retained sessions, not
per visitor; expired idle sessions are removed before capacity is checked. The
8-run cap applies to each session and rejects another preparation before spending
the process preparation allowance. Terminal runs still count toward that session's
8-run limit. The 512-record cap is per session and retains accepted command IDs,
including the server-generated start_run command for successful goal admission.
The visitor's dialogue command and that internal command are separate records;
bootstrap and read-only requests do not add records. Existing idempotency records
are not evicted.

Preparation is denied when more than 430 records are already retained (431 or
more), independently of the 8-run limit. The base coordinator rejects new non-stop
commands at 480 records; preset dialogue checks the same threshold. Counts 480
through 511 leave 32 record slots reserved for stop; a new stop is rejected at
512. Preset reservation release follows its ownership/lifecycle guard and records
its acknowledgement without a separate 480 check, within the headroom left by
preparation and bounded dialogue. Rejected commands add no records. Replay of an
existing command is checked before capacity and consumes no new slot; changed
payloads for an existing command ID remain conflicts, including at capacity.
Global request buckets bound ingress without storing IPs; no visitor fairness or
DDoS protection claim. Deployment still requires resource isolation and transport
review. Restart is an explicit owner action and begins a new PoC allowance.
Admission closure does not claim cancellation of accepted work. Transport cutoff
does not prove an already accepted run stopped. No automatic restart/recovery.
Temporary synthetic evidence is bounded by the process allowance and removed only
after service shutdown. No measured evidence, usage analytics or real inference.

## Acceptance

Focused failure tests precede implementation. Verify secure cookie, exact host and
origin, denied admin/free text/provider selection, cross-session isolation, idempotency,
global bounds, no inference, status without bootstrap, status-only CORS, timeouts,
hysteresis/backoff and replay independence. Run existing Python/UI regression gates,
typecheck/build and recorded-export check. Browser and actual transport checks are
separate: passing local tests does not authorize station exposure or prove reachability.
