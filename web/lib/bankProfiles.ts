// Bank CSV column mappings (#457): the shapes of POST /api/uploads/inspect and POST /api/bank-profiles.
// Prose and validation rules: docs/api.md. The engine (engine/bank_profiles.py) reads and validates the same profile.

/** One bank's CSV layout. Every column named here must also be in `match`. */
export interface BankProfile {
  id: string;
  match: string[];
  date: { column: string; format: string };
  amount: { column: string } | { debit: string; credit: string };
  description: string;
  type?: string;
  balance?: string;
  skip_rows?: number;
  encoding?: "utf-8" | "cp1252";
  decimal?: "." | ",";
  footers?: string[];
}

export type ProfileOrigin = "builtin" | "firm";

/** A saved profile fits the file and parsed `rows` lines. */
export interface InspectFit { profile: BankProfile; origin: ProfileOrigin; rows: number }
/** No profile fits: the engine's UnknownLayout shape, for the mapping screen. */
export interface InspectUnknown { unknown: true; headers: string[]; sample_rows: string[][] }
export type InspectResponse = InspectFit | InspectUnknown;

export interface SaveProfileRequest { profile: BankProfile }
export interface SaveProfileResponse { profile: BankProfile; origin: "firm" }

export const PROFILE_ID = /^[a-z0-9][a-z0-9-]{0,63}$/;
export const SAMPLE_ROWS = 5;

export const isUnknown = (r: InspectResponse): r is InspectUnknown => "unknown" in r && r.unknown === true;
