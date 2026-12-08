import { describe, expect, it } from "vitest";
import { buildCall, OPERATIONS } from "./request.ts";

const g = (v: Record<string, unknown>) => (n: string) => v[n] ?? "";

describe("buildCall", () => {
  it("saves a draft, a scheduled post and an immediate one through posts.save", () => {
    const v = {
      text: "Hi",
      channelIds: "c1, c2",
      mediaIds: "m1",
      scheduledAt: "2027-01-31T09:00:00Z",
      idempotencyKey: "k",
    };
    const draft = buildCall("post", "create", g(v));
    expect(draft).toMatchObject({ method: "POST", path: "/posts" });
    expect(draft.body).toMatchObject({
      action: "draft",
      parts: [{ text: "Hi", mediaIds: ["m1"] }],
      targets: [{ channelId: "c1" }, { channelId: "c2" }],
      idempotencyKey: "k",
    });
    expect(draft.body).not.toHaveProperty("scheduledAt");
    expect(buildCall("post", "schedule", g(v)).body).toMatchObject({
      action: "schedule",
      scheduledAt: v.scheduledAt,
    });
    expect(buildCall("post", "publish", g(v)).body).toMatchObject({ action: "now" });
  });

  it("refuses a post without channels", () => {
    expect(() => buildCall("post", "create", g({ text: "x" }))).toThrow(/channel/);
  });

  it("reads, lists and deletes posts", () => {
    expect(buildCall("post", "get", g({ postId: "a/b" })).path).toBe("/posts/a%2Fb");
    expect(buildCall("post", "delete", g({ postId: "p" }))).toMatchObject({
      method: "DELETE",
      path: "/posts/p",
    });
    expect(buildCall("post", "list", g({ status: "draft,failed", limit: 5 })).qs).toEqual({
      status: ["draft", "failed"],
      limit: 5,
    });
  });

  it("builds bulk import, media, channel, analytics, inbox and webhook calls", () => {
    expect(
      buildCall("post", "bulkImport", g({ csv: "a", mode: "queue", dryRun: true })).body,
    ).toEqual({ csv: "a", mode: "queue", dryRun: true });
    expect(buildCall("media", "importUrl", g({ url: "https://x/y.png" })).body).toEqual({
      url: "https://x/y.png",
    });
    expect(buildCall("channel", "limits", g({ channelId: "c" })).path).toBe("/channels/c/limits");
    expect(buildCall("channel", "status", g({ channelId: "c" })).path).toBe("/channels/c/status");
    expect(buildCall("analytics", "channel", g({ channelId: "c", days: 7 })).qs).toEqual({
      days: 7,
    });
    expect(buildCall("analytics", "export", g({ channelId: "c" })).qs).toMatchObject({
      table: "posts",
      format: "csv",
    });
    expect(buildCall("inbox", "reply", g({ itemId: "i", text: "ok" }))).toMatchObject({
      path: "/inbox/i/reply",
      body: { text: "ok" },
    });
    expect(buildCall("webhook", "create", g({ url: "https://h" })).body).toEqual({
      url: "https://h",
      events: ["*"],
    });
    expect(buildCall("webhook", "test", g({ webhookId: "w" })).path).toBe("/webhooks/w/test");
  });

  it("throws on an unknown operation and lists every operation", () => {
    expect(() => buildCall("post", "nope", g({}))).toThrow(/Unknown/);
    expect(Object.keys(OPERATIONS)).toEqual([
      "post",
      "media",
      "channel",
      "analytics",
      "inbox",
      "webhook",
    ]);
  });
});
