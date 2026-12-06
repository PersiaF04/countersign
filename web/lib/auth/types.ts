// Auth contract (#340): roles, sessions, invites, the audit log and the /api/auth request and response shapes.
// Owned by web/lib (Claude); the sign-in, invite and team screens (#345) build against it. Prose: docs/auth.md.

export const ROLES = ["owner", "reviewer", "preparer"] as const;
export type Role = (typeof ROLES)[number];

/** What each role may do. A preparer drafts and uploads but never countersigns. */
export const CAN = {
  countersign: ["owner", "reviewer"],
  upload: ["owner", "reviewer", "preparer"],
  invite: ["owner"],
  readTeam: ["owner", "reviewer"],
  readAudit: ["owner"],
  issueClientLink: ["owner", "reviewer"],
} as const satisfies Record<string, readonly Role[]>;
export type Permission = keyof typeof CAN;
export const can = (role: Role, p: Permission) => (CAN[p] as readonly Role[]).includes(role);

export interface User { id: string; firmId: string; name: string; role: Role; createdAt: string }

/** One passkey. `id` and `publicKey` are base64url. */
export interface Credential { id: string; userId: string; publicKey: string; counter: number; transports?: string[] }

/** Single use, 24 h. Only the SHA-256 of the token is stored; the token itself is only in the link. */
export interface Invite { tokenHash: string; firmId: string; role: Role; createdBy: string | null; expiresAt: string; usedAt: string | null }

/** A WebAuthn challenge, kept server-side for 5 minutes and deleted the first time it is used. */
export interface Challenge { challenge: string; kind: "register" | "login"; inviteHash?: string; userId?: string; name?: string; expiresAt: string }

/** Server-side session: the cookie carries a random token and only its SHA-256 is stored. 12 h. */
export interface Session { tokenHash: string; userId: string; firmId: string; expiresAt: string }

export type AuditAction = "sign_in" | "decision" | "upload" | "invite" | "client_reply" | "client_link_issued"
  | "onboarding_step_completed" | "activated" | "case_open" | "payment_run_checked" | "hold_released" | "bank_profile_saved";
export interface AuditRow { id: string; at: string; firmId: string; userId: string; action: AuditAction; target: string; detail?: string }

export const SESSION_COOKIE = "__Host-cs_session";
export const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
export const INVITE_TTL_MS = 24 * 60 * 60 * 1000;
export const CHALLENGE_TTL_MS = 5 * 60 * 1000;
/** Unfinished sign-in ceremonies kept at most; the oldest go first. */
export const MAX_CHALLENGES = 1000;

/** Auth runs only when COUNTERSIGN_AUTH=1; otherwise the public sample deploy stays open. */
export const authEnabled = (env: Record<string, string | undefined> = process.env) => env.COUNTERSIGN_AUTH === "1";

// ---- /api/auth request and response bodies. Errors are always `{ error: string }` with a 4xx status. ----

/** GET /api/auth/session. `authEnabled: false` means the deploy is open and there is no user. */
export type SessionResponse =
  | { authEnabled: false }
  | { authEnabled: true; user: Pick<User, "id" | "name" | "role">; firmId: string };
export type SignedIn = Extract<SessionResponse, { authEnabled: true }>;

/** POST /api/auth/register/options. `token` is the invite token from the link. */
export interface RegisterOptionsRequest { token: string; name: string }
/** POST /api/auth/register/verify. `response` is what startRegistration() returned. */
export interface RegisterVerifyRequest { token: string; response: unknown }
/** POST /api/auth/login/verify. `response` is what startAuthentication() returned. */
export interface LoginVerifyRequest { response: unknown }
/** register/options and login/options answer with `optionsJSON` for @simplewebauthn/browser. */
export interface OptionsResponse { options: unknown }
/** register/verify and login/verify set the session cookie and answer with the session. */
export type VerifyResponse = SignedIn;

/** POST /api/auth/invites (owner). The link holds the token once; it is never shown again. */
export interface CreateInviteRequest { role: Role }
export interface CreateInviteResponse { link: string; role: Role; expiresAt: string }

/** GET /api/auth/team (owner, reviewer). This firm only. */
export interface TeamResponse { members: Pick<User, "id" | "name" | "role" | "createdAt">[] }

/** POST /api/client-links (owner, reviewer; auth on). `url` holds the token in its #fragment; `expires` is ISO, ≤ 7 days. */
export interface ClientLinkRequest { client: string; case: string }
export interface ClientLinkResponse { url: string; expires: string }
/** GET /api/client-reply (#533), sent `Authorization: Bearer <link>`: what the reply page shows. No figures; ISO dates. */
export interface ClientReplyView {
  firm: { name: string };
  client: { id: string; name: string; contact: string };
  case: { id: string; title: string; question: string | null; why: string | null; due: string | null };
  expires: string;
}

/** GET /api/audit?offset=N (owner). Most recent first, this firm only, 500 a page; `next` is the next offset. */
export interface AuditResponse { rows: AuditRow[]; next?: number }
