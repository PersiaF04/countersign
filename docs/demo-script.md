# Demo script (2:00)

Read by a person on the team over a screen recording. **No AI narration** (it's banned). Judges stop at 2:00, so rehearse once with a timer.

Setup before recording: open https://larkhall-deal-check.vercel.app in a clean browser window at 1440 x 900, zoom 100%, signed out of everything else. Have a mic for the voice beat. Reset any earlier decision so "Just decided" shows "Nothing yet."

## 0:00 to 0:15: who it's for and the moment

**On screen:** the top of the review screen. Point the cursor at Maya's WhatsApp line ("did you see the email?? can I take it?? 😳").

**Say:**
> "This is Fiona, an accountant at Keane & Keith. Last night her client Maya, who runs Larkhall Coffee Roasters, forwarded a deal from Steamline: 1,400 kilos a month, ten times her biggest café, paid in 60 days. Maya's question is 'can I take it??', and Steamline wants a reply by 11 December."

## 0:15 to 1:30: the agent on Maya's real files

**0:15. Red alert.** Cursor on the red Bluebell banner ("Stop: payment held").
> "Before anything else, it read her emails and caught this: a 'new bank details' email from bluebell-coffee instead of bluebellcoffee, aimed at a real invoice. £4,324 is held until Fiona phones Bluebell on their known number."

Click **Keep payment held**.

**0:27. Verdict.** Scroll to the Verdict card.
> "The answer: yes, only if. With 60-day terms, Maya's bank goes to minus £9,104 in March. At 30 days it stays above £10,000."

**0:37. Click a figure to its source.** Click the lowest-balance figure, then in the Source panel point at the file and row, then click **Close**.
> "Every number opens its source. This one starts from the closing balance row of the November Thameside statement and the Bluebell bills, and says how it was worked out. Code does all the maths. The model never invents a number."

**0:50. The 30/60/90 toggle.** In "What if", click **30**, then **60**, then **90**. Pause on each so the lowest balance and extra cash update.
> "Fiona can try the terms: 30 days is fine, 60 needs about £19,500 of extra cash, 90 is worse."

**1:00. Maya asks by voice.** Click the mic and say:
> "What if Steamline pays in 30 days?"

Let the answer show (the same scenario row). If voice is off, type the question; that fallback is labelled.

**1:08. The checker rejects a made-up amount.** In "Draft reply to Maya", click into the draft and change one amount to a made-up figure, for example "£12,000 of extra cash". Click **Re-check my edit**. Point at "Not matching a computed figure: £12,000".
> "The draft is written by a model, but every pound and date is checked against the engine. I've just typed a number that isn't real, and it refuses it."

Undo the edit and click **Re-check my edit** so it shows "Every £ and date checked against computed figures."

**1:18. The question for Maya.** Point at "One question for Maya".
> "What it can't tell from the files, it asks: how much weight Maya's beans lose in roasting, and how many kilos she can roast in a week."

**1:24. Approve.** Click **Approve**. Point at "Just decided" and "Saved".
> "Fiona approves. The decision is saved through n8n, and nothing goes to Maya without her."

## 1:30 to 2:00: what we learned and what's next

**On screen:** the README "What it found" section, then the architecture sketch.

**1:30.**
> "An accountant told us today: _[PLACEHOLDER: the accountant's quote that changed the build, for example about wanting every number traced to a file]_. That's why every figure carries its source."

**1:42.**
> "One thing we'd change for more clients: a reader per client behind one Figure and source contract, so the rest stays the same."

**1:50.**
> "The same engine works for Sam, a builder on CIS, or Ellie, who sells on Etsy: a different reader, the same checked answer. Larkhall deal check."

Stop recording at 2:00 at the latest.
