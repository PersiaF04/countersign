import { describe, expect, it } from "vitest";
import { activityFeed } from "./feed";

describe("activityFeed", () => {
  it("says Not connected when N8N_ACTIVITY_FEED is unset or blank", () => {
    expect(activityFeed({})).toMatchObject({ connected: false, label: "Not connected" });
    expect(activityFeed({ N8N_ACTIVITY_FEED: " " }).connected).toBe(false);
  });
  it("shows the feed when configured", () => {
    expect(activityFeed({ N8N_ACTIVITY_FEED: "https://n8n.example.test/webhook/countersign-activity" }).label).toBe("Connected");
  });
});
