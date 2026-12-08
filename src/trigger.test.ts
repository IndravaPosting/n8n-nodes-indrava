import { createHmac } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { verifySignature } from "./signature.ts";
import { exists, receive, register, type Store, unregister } from "./trigger.ts";

const secret = `whsec_${Buffer.from("topsecretkey").toString("base64")}`;
const sign = (id: string, ts: number, body: string) =>
  `v1,${createHmac("sha256", Buffer.from("topsecretkey")).update(`${id}.${ts}.${body}`).digest("base64")}`;
const now = 1_800_000_000_000;
vi.useFakeTimers({ now });
const headers = (body: string, ts = now / 1000) => ({
  "webhook-id": "msg_1",
  "webhook-timestamp": String(ts),
  "webhook-signature": `v1,AAAA ${sign("msg_1", ts, body)}`,
});

describe("trigger lifecycle", () => {
  it("registers, finds, verifies and unregisters", async () => {
    const store: Store = {};
    const api = vi.fn(async (method: string) => (method === "POST" ? { id: "w1", secret } : {}));
    expect(await exists(api, store)).toBe(false);
    await register(api, store, "https://n8n/webhook/x", ["post.failed"]);
    expect(api).toHaveBeenCalledWith("POST", "/webhooks", {
      url: "https://n8n/webhook/x",
      events: ["post.failed"],
    });
    expect(await exists(api, store)).toBe(true);

    const body = JSON.stringify({ type: "post.failed", data: { id: "p" } });
    expect(receive(store, body, headers(body))?.type).toBe("post.failed");
    expect(receive(store, `${body} `, headers(body))).toBeNull();

    await unregister(api, store);
    expect(api).toHaveBeenCalledWith("DELETE", "/webhooks/w1");
    expect(store).toEqual({});
  });

  it("treats a vanished endpoint as missing and survives a failed delete", async () => {
    const api = vi.fn().mockRejectedValue(new Error("404"));
    const store: Store = { webhookId: "w", secret };
    expect(await exists(api, store)).toBe(false);
    await expect(unregister(api, store)).resolves.toBeUndefined();
    expect(store.webhookId).toBeUndefined();
  });
});

describe("verifySignature", () => {
  const body = "{}";
  it("rejects stale timestamps, missing headers and a wrong secret", () => {
    expect(verifySignature(secret, body, headers(body), now)).toBe(true);
    expect(verifySignature(secret, body, headers(body, now / 1000 - 600), now)).toBe(false);
    expect(verifySignature(secret, body, {}, now)).toBe(false);
    expect(
      verifySignature(`whsec_${Buffer.from("other").toString("base64")}`, body, headers(body), now),
    ).toBe(false);
  });
});
