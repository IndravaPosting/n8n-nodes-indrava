import type { Call } from "./request.ts";

export const apiUrl = (baseUrl: string, call: Pick<Call, "path">) =>
  `${baseUrl.replace(/\/+$/, "")}/api/v1${call.path}`;
