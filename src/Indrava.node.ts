import type {
  IExecuteFunctions,
  IHttpRequestOptions,
  INodeExecutionData,
  INodeProperties,
  INodeType,
  INodeTypeDescription,
} from "n8n-workflow";
import { NodeConnectionTypes, NodeOperationError } from "n8n-workflow";
import { apiUrl } from "./client.ts";
import { buildCall, OPERATIONS } from "./request.ts";

const LABELS: Record<string, string> = {
  bulkImport: "Bulk Import",
  importUrl: "Import by URL",
};
const title = (s: string) => LABELS[s] ?? s.replace(/^./, (c) => c.toUpperCase());

/** One input field, shown only for the listed operations of a resource. */
function field(
  name: string,
  displayName: string,
  resource: string,
  operations: string[],
  extra: Partial<INodeProperties> = {},
): INodeProperties {
  return {
    displayName,
    name,
    type: "string",
    default: "",
    displayOptions: { show: { resource: [resource], operation: operations } },
    ...extra,
  } as INodeProperties;
}
const POST_SAVE = ["create", "schedule", "publish"];
const properties: INodeProperties[] = [
  {
    displayName: "Resource",
    name: "resource",
    type: "options",
    noDataExpression: true,
    default: "post",
    options: [
      { name: "Post", value: "post" },
      { name: "Media", value: "media" },
      { name: "Channel", value: "channel" },
      { name: "Analytics", value: "analytics" },
      { name: "Inbox", value: "inbox" },
      { name: "Webhook Endpoint", value: "webhook" },
    ],
  },
  ...Object.entries(OPERATIONS).map(
    ([resource, ops]): INodeProperties => ({
      displayName: "Operation",
      name: "operation",
      type: "options",
      noDataExpression: true,
      displayOptions: { show: { resource: [resource] } },
      default: ops[0] ?? "",
      options: [
        ...ops.map((value) => ({ name: title(value), value })),
        ...(resource === "media" ? [{ name: "Upload", value: "upload" }] : []),
      ],
    }),
  ),
  field("text", "Text", "post", POST_SAVE, { typeOptions: { rows: 4 }, required: true }),
  field("channelIds", "Channel IDs", "post", POST_SAVE, {
    description: "Comma separated ids from the Channel > List operation",
    required: true,
  }),
  field("mediaIds", "Media IDs", "post", POST_SAVE, { description: "Comma separated" }),
  field("scheduledAt", "Schedule At", "post", ["schedule"], {
    description: "ISO 8601 time with an offset, e.g. 2027-01-31T09:00:00Z",
    required: true,
  }),
  field("idempotencyKey", "Idempotency Key", "post", POST_SAVE, {
    description: "Makes a retry return the first post instead of making a second",
  }),
  field("postId", "Post ID", "post", ["get", "delete"], { required: true }),
  field("status", "Status", "post", ["list"], {
    description: "Comma separated: draft, scheduled, published, failed ...",
  }),
  field("channelId", "Channel ID", "post", ["list"]),
  field("from", "From", "post", ["list"]),
  field("to", "To", "post", ["list"]),
  field("limit", "Limit", "post", ["list"], { type: "number", default: 50 }),
  field("csv", "CSV", "post", ["bulkImport"], {
    typeOptions: { rows: 6 },
    required: true,
    description: "The template's columns (GET /posts/import/template)",
  }),
  field("mode", "Mode", "post", ["bulkImport"], {
    type: "options",
    default: "draft",
    options: [
      { name: "Drafts", value: "draft" },
      { name: "Schedule", value: "schedule" },
      { name: "Queue", value: "queue" },
    ],
  }),
  field("dryRun", "Dry Run", "post", ["bulkImport"], { type: "boolean", default: true }),
  field("url", "File URL", "media", ["importUrl"], { required: true }),
  field("binaryProperty", "Input Binary Field", "media", ["upload"], { default: "data" }),
  field("channelId", "Channel ID", "channel", ["status", "limits"], { required: true }),
  field("postId", "Post ID", "analytics", ["post"], { required: true }),
  field("channelId", "Channel ID", "analytics", ["channel", "export"], { required: true }),
  field("days", "Days", "analytics", ["channel"], { type: "number", default: 30 }),
  field("table", "Table", "analytics", ["export"], {
    type: "options",
    default: "posts",
    options: ["overview", "channels", "posts", "bestTime", "tags"].map((v) => ({
      name: v,
      value: v,
    })),
  }),
  field("state", "State", "inbox", ["list"]),
  field("itemId", "Item ID", "inbox", ["reply"], { required: true }),
  field("text", "Reply", "inbox", ["reply"], { required: true }),
  field("url", "URL", "webhook", ["create"], { required: true, description: "https only" }),
  field("events", "Events", "webhook", ["create"], {
    default: "*",
    description: "Comma separated",
  }),
  field("webhookId", "Webhook ID", "webhook", ["delete", "test"], { required: true }),
];

export class Indrava implements INodeType {
  description: INodeTypeDescription = {
    displayName: "Indrava",
    name: "indrava",
    icon: "file:indrava.svg",
    group: ["transform"],
    version: 1,
    subtitle: '={{$parameter["resource"] + ": " + $parameter["operation"]}}',
    description: "Schedule and publish social media posts, read analytics and answer the inbox",
    defaults: { name: "Indrava" },
    inputs: [NodeConnectionTypes.Main],
    outputs: [NodeConnectionTypes.Main],
    credentials: [{ name: "indravaApi", required: true }],
    properties,
  };

  async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
    const { baseUrl } = await this.getCredentials("indravaApi");
    const out: INodeExecutionData[] = [];
    for (let i = 0; i < this.getInputData().length; i++) {
      try {
        const resource = this.getNodeParameter("resource", i) as string;
        const operation = this.getNodeParameter("operation", i) as string;
        const get = (name: string) => {
          try {
            return this.getNodeParameter(name, i, "");
          } catch {
            return ""; // a field that is not shown for this operation has no value
          }
        };
        let options: IHttpRequestOptions;
        if (resource === "media" && operation === "upload") {
          const name = get("binaryProperty") as string;
          const meta = this.helpers.assertBinaryData(i, name);
          const data = await this.helpers.getBinaryDataBuffer(i, name);
          const form = new FormData();
          form.set(
            "file",
            new Blob([new Uint8Array(data)], { type: meta.mimeType }),
            meta.fileName ?? "upload",
          );
          // outside /api/v1: the one route that takes a file instead of JSON
          options = {
            method: "POST",
            url: `${String(baseUrl).replace(/\/+$/, "")}/media/upload`,
            body: form,
          };
        } else {
          const call = buildCall(resource, operation, get);
          options = {
            method: call.method,
            url: apiUrl(String(baseUrl), call),
            qs: call.qs,
            body: call.body,
            json: true,
          };
        }
        const res = await this.helpers.httpRequestWithAuthentication.call(
          this,
          "indravaApi",
          options,
        );
        const items = Array.isArray(res) ? res : [res];
        for (const json of items) out.push({ json: json ?? {}, pairedItem: { item: i } });
      } catch (error) {
        if (!this.continueOnFail())
          throw new NodeOperationError(this.getNode(), error as Error, { itemIndex: i });
        out.push({ json: { error: (error as Error).message }, pairedItem: { item: i } });
      }
    }
    return [out];
  }
}
