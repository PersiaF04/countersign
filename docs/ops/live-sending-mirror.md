# Live sending on the mirror (#580)

Runbook skeleton. Run the five steps in order and do not start a step until the last one verified.
Vercel stays the open sample and is not changed: none of these steps touch the Vercel project or its env vars.

Env names used on the mirror host:

| Name | Value |
|---|---|
| `N8N_DELIVERY_WEBHOOK` | n8n countersigned webhook URL |
| `N8N_DELIVERY_SECRET` | shared secret for that webhook (never in the repo) |
| `COUNTERSIGN_TEST_CHAT_ID` | the team's Telegram test chat |
| `COUNTERSIGN_DB` | absolute path to the SQLite file |
| `COUNTERSIGN_AUTH=1` | sign-in required |
| `COUNTERSIGN_TEST_ONLY=1` | sends go to the team's test chat only |

## 1. Prove it against the fake n8n

### Do
### Verify
### Roll back

## 2. Set the mirror host env

### Do
### Verify
### Roll back

## 3. Run the preflight

### Do
### Verify
### Roll back

## 4. Send one countersigned message to the test chat

### Do
### Verify
### Roll back

## 5. Record the evidence and hand over

### Do
### Verify
### Roll back

## Log

| Step | Time (UTC) | Result | Evidence |
|---|---|---|---|
