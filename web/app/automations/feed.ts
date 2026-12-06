// Honest state for the n8n activity feed (n8n/activity-feed.json): unset env means not connected.
export function activityFeed(env: Record<string, string | undefined> = process.env) {
  return env.N8N_ACTIVITY_FEED?.trim()
    ? { connected: true, label: "Connected", detail: "Desk activity is appended to the n8n Activity table." }
    : { connected: false, label: "Not connected", detail: "N8N_ACTIVITY_FEED is not set, so no activity is logged anywhere yet." };
}
