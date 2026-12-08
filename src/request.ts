export type Call = {
  method: "GET" | "POST" | "DELETE";
  /** Relative to `/api/v1`. */
  path: string;
  qs?: Record<string, string | number | string[]>;
  body?: Record<string, unknown>;
};
export type Get = (name: string) => unknown;

const text = (v: unknown) => (typeof v === "string" ? v : "");
const list = (v: unknown) =>
  text(v)
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
const enc = encodeURIComponent;
/** Query values that are empty are left out. */
const query = (q: Record<string, unknown>) =>
  Object.fromEntries(
    Object.entries(q).filter(
      ([, v]) => v !== "" && v !== undefined && !(Array.isArray(v) && !v.length),
    ),
  ) as NonNullable<Call["qs"]>;

/** `action` decides what the API does with a post (see `posts.save`). */
function savePost(get: Get, action: "draft" | "schedule" | "now"): Call {
  const mediaIds = list(get("mediaIds"));
  const channelIds = list(get("channelIds"));
  if (!channelIds.length) throw new Error("Give at least one channel id");
  return {
    method: "POST",
    path: "/posts",
    body: {
      action,
      parts: [{ text: text(get("text")), ...(mediaIds.length && { mediaIds }) }],
      targets: channelIds.map((channelId) => ({ channelId })),
      ...(action === "schedule" && { scheduledAt: text(get("scheduledAt")) }),
      ...(text(get("idempotencyKey")) && { idempotencyKey: text(get("idempotencyKey")) }),
    },
  };
}

const BUILD: Record<string, Record<string, (get: Get) => Call>> = {
  post: {
    create: (g) => savePost(g, "draft"),
    schedule: (g) => savePost(g, "schedule"),
    publish: (g) => savePost(g, "now"),
    get: (g) => ({ method: "GET", path: `/posts/${enc(text(g("postId")))}` }),
    list: (g) => ({
      method: "GET",
      path: "/posts",
      qs: query({
        status: list(g("status")),
        channelId: text(g("channelId")),
        from: text(g("from")),
        to: text(g("to")),
        limit: g("limit") ? Number(g("limit")) : "",
      }),
    }),
    delete: (g) => ({ method: "DELETE", path: `/posts/${enc(text(g("postId")))}` }),
    bulkImport: (g) => ({
      method: "POST",
      path: "/posts/import",
      body: {
        csv: text(g("csv")),
        mode: text(g("mode")) || "draft",
        ...(text(g("format")) && { format: text(g("format")) }),
        ...(g("dryRun") === true && { dryRun: true }),
      },
    }),
  },
  media: {
    importUrl: (g) => ({ method: "POST", path: "/media/import", body: { url: text(g("url")) } }),
  },
  channel: {
    list: () => ({ method: "GET", path: "/channels" }),
    status: (g) => ({ method: "GET", path: `/channels/${enc(text(g("channelId")))}/status` }),
    limits: (g) => ({ method: "GET", path: `/channels/${enc(text(g("channelId")))}/limits` }),
  },
  analytics: {
    post: (g) => ({ method: "GET", path: `/analytics/posts/${enc(text(g("postId")))}` }),
    channel: (g) => ({
      method: "GET",
      path: `/analytics/channels/${enc(text(g("channelId")))}`,
      qs: query({ days: g("days") ? Number(g("days")) : "" }),
    }),
    export: (g) => ({
      method: "GET",
      path: "/analytics/export",
      qs: query({
        table: text(g("table")) || "posts",
        format: "csv",
        channelId: text(g("channelId")),
      }),
    }),
  },
  inbox: {
    list: (g) => ({
      method: "GET",
      path: "/inbox",
      qs: query({
        state: text(g("state")),
        channelId: text(g("channelId")),
        limit: g("limit") ? Number(g("limit")) : "",
      }),
    }),
    reply: (g) => ({
      method: "POST",
      path: `/inbox/${enc(text(g("itemId")))}/reply`,
      body: { text: text(g("text")) },
    }),
  },
  webhook: {
    list: () => ({ method: "GET", path: "/webhooks" }),
    create: (g) => ({
      method: "POST",
      path: "/webhooks",
      body: { url: text(g("url")), events: list(g("events")).length ? list(g("events")) : ["*"] },
    }),
    delete: (g) => ({ method: "DELETE", path: `/webhooks/${enc(text(g("webhookId")))}` }),
    test: (g) => ({ method: "POST", path: `/webhooks/${enc(text(g("webhookId")))}/test` }),
  },
};

export function buildCall(resource: string, operation: string, get: Get): Call {
  const build = BUILD[resource]?.[operation];
  if (!build) throw new Error(`Unknown operation ${resource}.${operation}`);
  return build(get);
}

/** The operations of each resource, for the node's dropdowns. */
export const OPERATIONS = Object.fromEntries(
  Object.entries(BUILD).map(([resource, ops]) => [resource, Object.keys(ops)]),
);

/** The trigger's event choices: a subset of the event catalogue. */
export const TRIGGER_EVENTS = [
  "post.published",
  "post.failed",
  "post.scheduled",
  "target.published",
  "target.failed",
  "approval.requested",
  "approval.decided",
  "inbox.message_received",
  "channel.needs_reauth",
  "media.uploaded",
];
