import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Checks a delivery signed in the Standard Webhooks format (docs: Receive webhooks). `rawBody`
 * is the text exactly as received. The secret is `whsec_` plus base64.
 */
export function verifySignature(
  secret: string,
  rawBody: string,
  headers: Record<string, string | string[] | undefined>,
  now = Date.now(),
): boolean {
  const one = (name: string) => [headers[name]].flat()[0];
  const id = one("webhook-id");
  const timestamp = one("webhook-timestamp");
  const given = one("webhook-signature");
  if (!id || !timestamp || !given) return false;
  if (!(Math.abs(now / 1000 - Number(timestamp)) <= 300)) return false; // also rejects NaN
  const key = Buffer.from(secret.replace(/^whsec_/, ""), "base64");
  const expected = createHmac("sha256", key).update(`${id}.${timestamp}.${rawBody}`).digest();
  // several signatures may be listed, space separated, while a secret is being rotated
  return given.split(" ").some((part) => {
    const [version, value] = part.split(",");
    if (version !== "v1" || !value) return false;
    const got = Buffer.from(value, "base64");
    return got.length === expected.length && timingSafeEqual(got, expected);
  });
}
