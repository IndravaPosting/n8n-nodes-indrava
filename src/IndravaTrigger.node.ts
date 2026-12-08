import type {
  IHookFunctions,
  INodeType,
  INodeTypeDescription,
  IWebhookFunctions,
  IWebhookResponseData,
} from "n8n-workflow";
import { NodeConnectionTypes } from "n8n-workflow";
import { apiUrl } from "./client.ts";
import { TRIGGER_EVENTS } from "./request.ts";
import { type Api, exists, receive, register, type Store, unregister } from "./trigger.ts";

async function connect(f: IHookFunctions) {
  const { baseUrl } = await f.getCredentials("indravaApi");
  const api: Api = (method, path, body) =>
    f.helpers.httpRequestWithAuthentication.call(f, "indravaApi", {
      method,
      url: apiUrl(String(baseUrl), { path }),
      body,
      json: true,
    });
  return { api, store: f.getWorkflowStaticData("node") as Store };
}

export class IndravaTrigger implements INodeType {
  description: INodeTypeDescription = {
    displayName: "Indrava Trigger",
    name: "indravaTrigger",
    icon: "file:indrava.svg",
    group: ["trigger"],
    version: 1,
    subtitle: '={{$parameter["events"].join(", ")}}',
    description: "Starts a workflow when something happens in Indrava",
    defaults: { name: "Indrava Trigger" },
    inputs: [],
    outputs: [NodeConnectionTypes.Main],
    credentials: [{ name: "indravaApi", required: true }],
    webhooks: [
      { name: "default", httpMethod: "POST", responseMode: "onReceived", path: "webhook" },
    ],
    properties: [
      {
        displayName: "Events",
        name: "events",
        type: "multiOptions",
        required: true,
        default: ["post.published"],
        options: TRIGGER_EVENTS.map((value) => ({ name: value, value })),
      },
    ],
  };

  webhookMethods = {
    default: {
      async checkExists(this: IHookFunctions) {
        const { api, store } = await connect(this);
        return exists(api, store);
      },
      async create(this: IHookFunctions) {
        const { api, store } = await connect(this);
        await register(
          api,
          store,
          this.getNodeWebhookUrl("default") as string,
          this.getNodeParameter("events") as string[],
        );
        return true;
      },
      async delete(this: IHookFunctions) {
        const { api, store } = await connect(this);
        await unregister(api, store);
        return true;
      },
    },
  };

  async webhook(this: IWebhookFunctions): Promise<IWebhookResponseData> {
    const req = this.getRequestObject();
    const raw = (req as unknown as { rawBody?: Buffer }).rawBody?.toString("utf8") ?? "";
    const event = receive(this.getWorkflowStaticData("node") as Store, raw, req.headers);
    if (!event) {
      this.getResponseObject().status(400).end();
      return { noWebhookResponse: true };
    }
    return { workflowData: [this.helpers.returnJsonArray(event as never)] };
  }
}
