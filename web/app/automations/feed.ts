// Honest state for the n8n activity feed (n8n/activity-feed.json): unset env means not connected.
export function activityFeed(env: Record<string, string | undefined> = process.env) {
  return env.N8N_ACTIVITY_FEED?.trim()
    ? { connected: true, label: "Connected", detail: "Events posted to that webhook are appended to the n8n Activity table. The desk does not post to it yet." }
    : { connected: false, label: "Not connected", detail: "N8N_ACTIVITY_FEED is not set, so no activity is logged anywhere yet." };
}
