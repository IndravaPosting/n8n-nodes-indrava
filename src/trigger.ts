import { verifySignature } from "./signature.ts";

export type Store = { webhookId?: string; secret?: string };
export type Api = (
  method: "GET" | "POST" | "DELETE",
  path: string,
  body?: object,
) => Promise<unknown>;

/** True when the endpoint made earlier still exists on Indrava. */
export async function exists(api: Api, store: Store): Promise<boolean> {
  if (!store.webhookId) return false;
  try {
    await api("GET", `/webhooks/${encodeURIComponent(store.webhookId)}`);
    return true;
  } catch {
    return false; // gone (404) or unreachable: make it again
  }
}

/** Registers the workflow's URL; the signing secret is only ever in this answer. */
export async function register(api: Api, store: Store, url: string, events: string[]) {
  const made = (await api("POST", "/webhooks", {
    url,
    events: events.length ? events : ["*"],
  })) as {
    id: string;
    secret: string;
  };
  store.webhookId = made.id;
  store.secret = made.secret;
}

export async function unregister(api: Api, store: Store) {
  if (store.webhookId) {
    try {
      await api("DELETE", `/webhooks/${encodeURIComponent(store.webhookId)}`);
    } catch {
      // already gone: deactivating must not fail
    }
  }
  delete store.webhookId;
  delete store.secret;
}

/** The event of a delivery, or null when its signature does not match. */
export function receive(
  store: Store,
  rawBody: string,
  headers: Record<string, string | string[] | undefined>,
) {
  if (!store.secret || !verifySignature(store.secret, rawBody, headers)) return null;
  return JSON.parse(rawBody) as { type: string; data: unknown };
}
