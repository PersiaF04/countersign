# WhatsApp (Twilio Sandbox)

The agent answers Maya on real WhatsApp through the Twilio WhatsApp Sandbox. It only talks to
team-controlled numbers: the sandbox only reaches numbers that joined it, and the app also
checks every number against `WHATSAPP_ALLOWED`. Every reply is built from `web/public/data/deal.json`
and must pass `checkDraft` (`web/lib/figureCheck.ts`); if it fails the reply is "I'll check with your reviewer".

- `POST /api/whatsapp`: Twilio inbound webhook. "can I take it" gets the verdict headline and the
  Bluebell payment-hold alert; "what if 30 days" / "90 days" / "18%" gets the scenario answer
  (`web/lib/scenario.ts`, shared with `/api/voice`). Voice notes are transcribed with ElevenLabs
  (`web/lib/stt.ts`). Requests without a valid `X-Twilio-Signature` are rejected (403).
- `POST /api/whatsapp/send` `{to, body}`: sends via the Twilio REST API, `WHATSAPP_ALLOWED` numbers only.
- With no Twilio env set, both routes return `{"status": "whatsapp off"}`.

## Setup

1. **Join the sandbox.** Twilio Console → Messaging → Try it out → Send a WhatsApp message. From each
   team phone, send the shown `join <code>` message to +1 415 523 8886.
2. **Set the webhook.** In Sandbox settings, set "When a message comes in" to
   `https://larkhall-deal-check.vercel.app/api/whatsapp` (method POST).
3. **Set env vars in Vercel** (Project → Settings → Environment Variables), then redeploy:

| Variable | Value |
| --- | --- |
| `TWILIO_ACCOUNT_SID` | Twilio Account SID |
| `TWILIO_AUTH_TOKEN` | Twilio Auth Token (also used to check webhook signatures) |
| `TWILIO_WHATSAPP_FROM` | `whatsapp:+14155238886` |
| `WHATSAPP_ALLOWED` | Comma-separated team numbers, e.g. `+447700900001,+447700900002` |
| `ELEVENLABS_API_KEY` | For voice notes (optional; without it voice notes get "please type") |
| `TWILIO_WEBHOOK_URL` | Optional: exact webhook URL if signature checks fail behind a proxy |
