# Auth: passkey sign-in, roles and the audit log (#340)

Types: `web/lib/auth/types.ts`. Screens (sign in, accept invite, team) are #345 and build against this page.

## Off unless `COUNTERSIGN_AUTH=1`

Auth is **off** unless the server has `COUNTERSIGN_AUTH=1`. With it off, every route behaves as before and
`GET /api/auth/session` answers `{ "authEnabled": false }`, so the public sample firm and demo deploy stay open
to anyone. Set it on a deploy that holds a real firm's files. Both modes are tested.

## Roles

| Role | Can |
|---|---|
| owner | everything below, plus invite people and read the audit log |
| reviewer | countersign (approve, edit, hold or reject a decision), upload, see the team, issue client links |
| preparer | read cases, upload, draft. **Cannot** post a countersign decision (403) |

## Sessions

- After a passkey sign-in the server sets `__Host-cs_session`: `HttpOnly; Secure; SameSite=Lax; Path=/`, 12 hours.
- The cookie holds 32 random bytes; the server stores only their SHA-256, so a leaked store can't sign anyone in.
- **firmId comes from the session, never from the request body or query.** Firm A's session can't read firm B's cases.

## Invites

- The first owner of a firm comes from the server CLI: `node web/scripts/invite.mjs --firm <id> --role owner`
  prints a link `<origin>/invite?token=<token>`. Owners invite others with `POST /api/auth/invites`.
- A token is single use and lasts 24 hours. Only its SHA-256 is stored. A used or expired token gets 410.

## WebAuthn

- `@simplewebauthn/server` (MIT) on the server, `@simplewebauthn/browser` on the page.
- Passkeys are discoverable (resident keys), so sign-in needs no user name.
- Each challenge is stored server-side for 5 minutes and deleted the first time it is used, so a replayed
  response is refused.
- RP ID and origin come from `COUNTERSIGN_RP_ID` and `COUNTERSIGN_ORIGIN`, else the request's own host.

## API

All bodies are JSON. Errors are `{ "error": string }` with 400 (bad body), 401 (no session), 403 (wrong role),
404 or 410 (invite used or expired).

| Route | Who | Request | Response |
|---|---|---|---|
| `GET /api/auth/session` | anyone | | `SessionResponse` (401 when auth is on and nobody is signed in) |
| `POST /api/auth/register/options` | invite holder | `{ token, name }` | `{ options }` for `startRegistration` |
| `POST /api/auth/register/verify` | invite holder | `{ token, response }` | `SignedIn`, sets the cookie |
| `POST /api/auth/login/options` | anyone | `{}` | `{ options }` for `startAuthentication` |
| `POST /api/auth/login/verify` | anyone | `{ response }` | `SignedIn`, sets the cookie |
| `POST /api/auth/logout` | anyone | | `{ ok: true }`, clears the cookie |
| `POST /api/auth/invites` | owner | `{ role }` | `{ link, role, expiresAt }` |
| `GET /api/auth/team` | owner, reviewer | | `{ members: [{ id, name, role, createdAt }] }` |
| `GET /api/audit?offset=N` | owner | | `{ rows: AuditRow[], next? }`, newest first, 500 a page |
| `POST /api/client-links` | owner, reviewer | `{ client, case }` | `{ url, expires }` (see Client links) |
| `POST /api/onboarding` | any signed-in role | `{ step, case? }` | `OnboardingState` (see Onboarding record) |
| `GET /api/onboarding` | any signed-in role | | `OnboardingState` |

Page flow for #345:

1. **Accept invite** (`/invite?token=…`): ask for a name, `register/options`, `startRegistration({ optionsJSON: options })`,
   then `register/verify`. On 410 say the link was used or has expired and to ask the firm owner for a new one.
2. **Sign in** (`/sign-in`): `login/options`, `startAuthentication({ optionsJSON: options })`, then `login/verify`.
3. **Team** (`/settings/team`): `GET /api/auth/team`; owners also get an invite form posting to `/api/auth/invites`.

## Guarded routes

With auth on, every `/api` route except `/api/auth/*` needs a session (401 without one). `POST /api/decisions`
needs owner or reviewer (403 for a preparer); the decision's `by` is the signed-in user, not the body.

- Each route calls `guard(req, permission?, firmData?)` (`web/lib/auth/guard.ts`); a test fails if a new route doesn't.
- `/api/whatsapp` keeps its Twilio signature check; `/api/voice-reply` takes `VOICE_REPLY_SECRET`, else a session.
- The client page's answer form posts to `/api/decisions`; with auth on it should post to `/api/client-reply`
  with the client link's token instead (see Client links).
- n8n sends `Authorization: Bearer $COUNTERSIGN_SERVICE_TOKEN` and acts as a preparer of `COUNTERSIGN_SERVICE_FIRM`
  (reads cases, posts receipts, never countersigns). Every workflow node that calls a Countersign `/api` route is
  built (n8n/build.mjs, #417) to use the header-auth credential named `Countersign service token` — create it once
  on the instance with `Authorization` = `Bearer <token>`; the token itself is never in the repo.
- This deploy serves one firm's data (`firm.json`): another firm's session sees an empty case list and 404s.

### Deploying a real firm: engine output outside `public/` (#496)

Everything under `web/public/data` is served to anyone, signed in or not, so it holds only the synthetic sample firm
(`web/lib/publicData.test.ts` fails on any other client or case there). With `COUNTERSIGN_AUTH=1`:

1. Point the engine's `--out` at a folder outside `web/public`, e.g. `python -m engine watch --clients <firm>/clients
   --state <file> --out /srv/countersign/out`, and set `COUNTERSIGN_OUT=/srv/countersign/out` for the web app
   (absolute, or relative to `web/`). Set `COUNTERSIGN_FIRM` to the firm's `firm.json`. Each night the watch publishes every client's output there (`<client>/catches.json`, per-check
   files, its receipts chase) and the firm's `cases/index.json`, payloads first and the manifest last, each file
   replaced whole (#531).
2. Pages read a client's catches, payment run and tax pot through `GET /api/clients/:client/:file` (`docs/api.md`),
   guarded and scoped to the session's firm, from that folder on every request: an engine rerun shows without a
   rebuild, and `POST /api/decisions` checks a hold release against the same files.
3. The route answers 503 rather than serve a firm's output from `web/public`: when `COUNTERSIGN_OUT` is inside it,
   or when `COUNTERSIGN_FIRM` names a real firm and `COUNTERSIGN_OUT` is unset.

## Client links (#400)

A client has no account, so the firm sends a signed link for one reply to one case (`web/lib/auth/clientLink.ts`).

- Token: `base64url(JSON) "." base64url(HMAC-SHA256)` over `{ firm, client, case, exp, purpose: "client-reply" }`,
  keyed by `COUNTERSIGN_CLIENT_LINK_SECRET` (32+ characters; without it no link signs or verifies). `signClientLink`
  caps `exp` at 7 days and `verifyClientLink` refuses a tampered, expired or longer-lived token.
- `POST /api/client-reply` with `Authorization: Bearer <token>` and `{ note, item? }`. Firm, client and case come
  from the token; `item`, if sent, must be `question:<case>` (403 otherwise). The answer is logged as
  `{ item, action: "client_reply", by: <client contact>, note }`: a client message, never a countersign decision,
  never `text` and never sent to n8n. Each one writes an audit row `client_reply` by `client:<client id>`.
  Answers `{ persisted, via, decision, log, error? }` like `/api/decisions` (`persisted` only on a durable log).
- 401 for a missing, tampered or expired link; 404 when the case isn't this firm's or the client's. Any other
  `/api` route sent a valid client link answers 403, so it can't countersign.
- The route checks the link itself, with auth on or off; with auth off nothing else changes.
- **Single use (#448), opt in:** `COUNTERSIGN_CLIENT_LINK_SINGLE_USE=1` lets a link send one reply. The first
  valid reply claims the token's SHA-256 for its firm (`web/lib/clientLinkUse.ts`) in one atomic insert, so two at
  once can't both pass; a later one answers 410 "already been used", and the client page says to ask for a new link.
  A request refused for another reason (400, 403, 404) doesn't spend the link. The claim lives where decisions do:
  table `used_client_links` (firm, hash) in `COUNTERSIGN_DB`, else KV key `firm:<firm>:used-link:<hash>` kept an hour
  past the link's expiry; with neither, this process's memory in dev and 503 in production. 503 too if the store
  can't be reached, and `POST /api/client-links` answers 503 rather than issue a link nobody could use. If the reply
  then surely failed to reach the log (SQLite error, KV error status) the claim is given back so the client can resend;
  after a KV timeout, which may have saved it, the link stays spent. Unset, a link
  answers as often as the client likes until it expires, for follow-up answers.

### Issuing a link: `POST /api/client-links` (#452)

`{ client, case }` → `{ url, expires }` (`ClientLinkRequest` / `ClientLinkResponse` in `web/lib/auth/types.ts`).

- Owner or reviewer session only (`issueClientLink`): 401 without one, 403 for a preparer or a client link.
- firmId comes from the session. Another firm, an unknown case or a case of another client: 404. Missing field: 400.
- `url` is `<COUNTERSIGN_ORIGIN>/client/<client>#case=<case>&link=<token>`. The base is the configured origin,
  never the request Host; the token sits in the fragment so it stays out of server logs and Referer headers.
  The client page sends it as `Authorization: Bearer <token>` to `/api/client-reply`.
- `expires` is ISO, 7 days from now (the most `signClientLink` allows). The link lets the client reply to that
  case's question only: no figures, no countersign.
- Each link writes an audit row `client_link_issued`, target `question:<case>`, detail `client:<client>`.
- Auth off: 404 with the reason (links only matter when sign-in is on). 503 when `COUNTERSIGN_ORIGIN` or
  `COUNTERSIGN_CLIENT_LINK_SECRET` is not set.

## Onboarding record (#458)

The onboarding checklist (#441) is kept firm-wide in the audit log, so it survives a new browser. Types:
`OnboardingRequest`, `OnboardingState`, `STEP_IDS` and `onboardingState()` in `web/lib/onboarding.ts`.

- `POST /api/onboarding { step, case? }`: `step` is one of `STEP_IDS` (`firm`, `reviewer`, `client`, `bank`, `case`),
  else 400. The first time the firm completes a step it writes `onboarding_step_completed`, target the step id;
  a repeat writes nothing. When the last step (`case`) is first recorded it also writes `activated`, target the
  firm id: once per firm, ever.
- `case` (optional) names a case the caller just opened. It must be a case of the caller's firm (else 404), and
  it writes a `case_open` row, target `case:<id>`, on every open.
- `GET /api/onboarding` and both answers: `OnboardingState`,
  `{ "recorded": true, "steps": [{ "id", "at" }], "activated": "<ISO>" | null }`: each recorded step with its
  first completion time, in checklist order, and when the firm was activated.
- Auth off: nothing is kept (there is no audit log), so both answer `{ recorded: false, steps: [], activated: null }`
  and the checklist stays browser-only.

## Audit log

One row per sign-in, decision, upload and invite, plus the onboarding rows above and one per saved bank profile (`bank_profile_saved`, target the profile id, #457): `{ id, at, firmId, userId, action, target, detail? }`.
Rows are append-only and filtered by firm.

## Storage

Users, passkeys, invites, challenges, sessions and audit rows sit behind the `AuthStore` port (#368):

- **`COUNTERSIGN_DB` set:** the `auth_*` tables in that SQLite database (#339), `web/lib/auth/storeSqlite.ts`, with
  audit rows in its shared `audit` table (`web/lib/decisionStoreSqlite.ts`).
  Every change is one statement or one `BEGIN IMMEDIATE` transaction. The invite CLI inserts into the same database,
  so it can run while people sign in. On first start a JSON auth file left from before is copied in (users,
  passkeys, invites, sessions, audit rows) and renamed `<file>.imported`, so nobody has to enrol again.
- **Unset (dev):** a JSON file at `COUNTERSIGN_AUTH_FILE` (relative to `web/`; default `web/.data/auth.json`,
  git-ignored). It rewrites the whole file, so run one writer at a time.
- **Tests:** an in-memory adapter. The same contract tests run on the memory, file and SQLite adapters.
