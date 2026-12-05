# Demo script (2:00)

Read by a person on the team over a screen recording. **No AI narration** (it's banned). Judges stop at 2:00, so rehearse once with a timer.

Every number below comes from `web/public/data/deal.json` and `receipts.json`. Quote them exactly; don't round or improvise.

## Before recording

- Open https://larkhall-deal-check.vercel.app/ in a clean window, 1440 x 900, zoom 100%. Have a mic ready.
- **Load the page once, on camera.** The agent run starts by itself on load, and each run (and each **Run again**) writes a new HOLD row to the n8n bank-change log.
- Phone with WhatsApp open on the Twilio Sandbox chat, from a number in `WHATSAPP_ALLOWED`.
- Check the env vars in the table at the end. For anything that's off, say the fallback line, not the main line.

## 0:00 to 0:08: open

**On screen:** `/` loading. The red Bluebell banner is at the top, with the "Agent run" card under it.

> "Fiona is an accountant at Keane & Keith. Her client Maya, who runs Larkhall Coffee Roasters, sent her one WhatsApp: 'did you see the email?? can I take it??' Steamline wants 1,400 kilos a month at 60 days, with a reply by 11 December."

## 0:08 to 0:30: the agent run plays

**On screen:** the "Agent run: Maya's files to Fiona's sign-off" card. Let its nine steps tick. Don't click anything.

> "It reads Maya's files: an email, a voice-note transcript and the chat. Ten more go to 'needs a person'. It pulls the offer out of Steamline's email and checks every field against the text: 1,400 kilos a month, from 11 January, 60 days, 12 months, price fixed."

Step 03 turns red ("£4,324.00 payment HELD … n8n: HOLD logged #…").

> "It rebuilds her cash from the bank, day by day. Her usual dip inside the month is £10,402.09. Without the deal her lowest point is minus £884.19. With it, minus £9,104.81 on 11 March."

Steps 07 and 08: the draft types out and every figure gets a green tick.

> "A model writes a reply to Maya, and code checks every pound and date against the books."

- **Needs `ANTHROPIC_API_KEY`.** Without it, step 07 says "Recorded replay, not a live model call (no API key)". **Say:** "No model key here, so this is a recorded draft, and it's labelled. The checker still runs on it live."
- If step 03 says "n8n not reached (…)", **say:** "n8n didn't confirm the hold, and the screen says so instead of pretending."

## 0:30 to 0:40: the red Bluebell alert

**On screen:** scroll up to the red "Stop: payment held" banner.

> "This is what it found first. Someone sent a 'new bank details' email from bluebell-coffee instead of bluebellcoffee, aimed at a real bill: BCI-5549, £4,324.00, due 9 December. The payment is held, and the hold is logged in n8n, until Fiona phones Bluebell on the number she already has."

(Optional, if `N8N_DECISION_WEBHOOK` is set: click **Keep payment held**.)

## 0:40 to 0:55: the verdict

**On screen:** Verdict card, B1. Point at the green headline, then the four conditions.

> "The answer: yes, only if. At Steamline's 60 days, Maya's bank goes to minus £9,104.81 on 11 March 2027. At 30 days, the lowest is £10,335.33 on 9 February. Or she needs £19,506.90 of extra cash in place first. Plus a price-review clause, because Bluebell's price list ends on 31 December. And the Bluebell payment stays held."

Click the "Lowest balance with the deal (60 days)" tile in Key figures, show the Source panel, then **Close**.

> "Every number opens its source file and row. Code does the maths. The model never makes up a number."

## 0:55 to 1:10: voice what-if

**On screen:** Assumptions (D1) → "Ask it out loud". Hold **Hold to talk** and say:

> "What if Steamline pays in 30 days?"

Let it speak, then point at the answer line: "If Steamline pays in 30 days with 15% roast loss, your lowest balance is £10,335.33 on 9 February; you'd need £66.76 extra to stay above your usual mid-month dip." Click **Confirm: use this for the reply**. The 30/60/90 toggle switches to 30 days.

> "The answer comes from the engine's scenario table, not from a model."

- **Needs `ELEVENLABS_API_KEY`** for speech in and out. Without it, type "What if Steamline pays in 30 days?" into the box and click **Ask**. The screen shows "Voice off: no ElevenLabs key". **Say:** "Voice is off here, so I'm typing it. It's the same answer from the same table."

## 1:10 to 1:22: Fiona decides

**On screen:** click **Approve** (in Sign-off, Z1, or step 09 of the agent run). Point at the status under "Just decided".

> "Fiona approves. That decision is now a row in the n8n decision log, and nothing goes to Maya without her."

- **Needs `N8N_DECISION_WEBHOOK`.** When it saves, the screen says "Saved via n8n". Without it, the screen says "Not saved: no decision store connected, shown here only" (or "Not saved: webhook unreachable…"). **Say:** "The decision log isn't connected in this build, so it tells you it wasn't saved. It never fakes a save."

## 1:22 to 1:40: Receipts tab

**On screen:** click the **Receipts** tab. Point at the check line ("receipt attached: 2/7 · amount match: 7/7 · date match: 7/7").

> "Tom at Keane & Keith asked Maya about seven payments. All seven match the statements by amount and date. Two have receipts and are ready for Fiona to approve. Four are still missing a receipt: £84.00, £82.80, £144.00 and £92.40."

Point at "Explained, no receipt needed": ATM Brixton, £300.00.

> "And the £300 cash withdrawal doesn't need a receipt. Maya's voice note says it's the float for her market stall, the change tin, not money spent."

The UI shows only an "Explained" pill here, not the voice-note text (source: `this-week/larkhall/transcripts/00000008-AUDIO-2026-12-02-07-41-00.txt`, line 1). Say it; don't point at it.

## 1:40 to 1:55: WhatsApp reply on the phone

**On screen:** the phone. Send "can I take it?" to the sandbox number.

The reply reads: "Yes, only if Steamline pays in 30 days or Maya raises cash first, and the price can be reviewed", then "Alert: Possible fake supplier email: Bluebell bank details 'changed'. Hold the £4,324.00 payment (BCI-5549, due 2026-12-09). Phone Bluebell on their known number".

> "Maya gets the same checked answer on WhatsApp. If she asks 'what if 30 days', she gets the scenario answer. If a reply ever fails the figure check, she gets 'I'll check with Fiona' instead."

- **Needs `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `WHATSAPP_ALLOWED`**, a joined sandbox and the webhook set (see `docs/whatsapp.md`). Without them, `/api/whatsapp` returns "whatsapp off" and the phone gets nothing. Don't show the phone. **Say:** "WhatsApp isn't connected in this build. Once Twilio is set up, Maya gets this verdict and the Bluebell hold, run through the same figure check."

## 1:55 to 2:00: close

> "Every figure is traced to a file and the payment is held. Fiona decides. That's Larkhall deal check."

Stop recording at 2:00 at the latest.

## Env vars this script depends on

| Step | Env var | If it's missing, the screen shows |
| --- | --- | --- |
| Draft in the agent run | `ANTHROPIC_API_KEY` | "Recorded replay, not a live model call (no API key)" |
| Bluebell hold log | `N8N_HOLD_WEBHOOK` (falls back to the team n8n webhook) | "n8n not reached (…)" only if n8n is down |
| Approve / Edit / Hold | `N8N_DECISION_WEBHOOK` | "Not saved: no decision store connected, shown here only" |
| Voice what-if | `ELEVENLABS_API_KEY` (optional `ELEVENLABS_VOICE_ID`) | "Voice off: no ElevenLabs key"; type the question instead |
| WhatsApp | `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `WHATSAPP_ALLOWED` | `{"status": "whatsapp off"}`; no reply on the phone |
