# Roadmap

What we would build next, in rough order. Nothing here is live yet.

## 1. Multi-tenant clients
Today there are two clients, Larkhall Coffee Roasters and Hughes Build & Renovate, each with its own reader in `engine/` and its own JSON file (`deal.json`, `hughes.json`). Next:

- One reader per client behind the same `Figure` contract (value plus file and row, page or message), so the forecast, the verdict, the figure check and the review screen work unchanged for every client.
- A client list that comes from data, not code, with each firm's clients kept apart: their files, their decisions and their chat channels.
- Per-client sign-in for Fiona's colleagues and per-client links for business owners like Maya and Sam.

## 2. Real bank feeds
The engine reads CSV exports from the synthetic data pack. Next:

- Read-only Open Banking connections, refreshed daily, so the cash forecast and the daily cash watch run on current balances.
- Keep the source on every figure: a bank-feed transaction ID takes the place of a CSV row.
- Flag gaps the way the Hughes check does today, when money lands in an account the books don't use.

## 3. WhatsApp on a paid sender
The WhatsApp agent works but runs on the Twilio Sandbox, which only reaches numbers that joined it, and trial accounts can only open a conversation with pre-approved templates. Next:

- A WhatsApp Business sender on a paid Twilio account, with approved templates for the messages the agent starts (a payment held, a deal answer ready).
- Keep the allow-list per client, so the agent only talks to people the firm has added.

## 4. Fiona's mobile app
Fiona approves from a desk today, or from the phone layout of the web app. Next:

- A mobile app with push notifications for new requests, held payments and cash alerts.
- Approve, edit or hold from the notification, with the same sources one tap away.
- Voice: ask "what if Steamline pays in 30 days?" and hear the checked answer.
