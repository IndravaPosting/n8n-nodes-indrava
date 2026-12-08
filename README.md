# n8n-nodes-indrava

[![CI](https://github.com/IndravaPosting/n8n-nodes-indrava/actions/workflows/ci.yml/badge.svg)](https://github.com/IndravaPosting/n8n-nodes-indrava/actions/workflows/ci.yml)
[![npm](https://img.shields.io/npm/v/n8n-nodes-indrava)](https://www.npmjs.com/package/n8n-nodes-indrava)

n8n community nodes for [Indrava](https://indrava.net), the social media scheduler. Create and
schedule posts, upload media, read analytics and the inbox, and trigger a workflow on Indrava events.

- **Indrava** node: Post (create draft, schedule, publish, get, list, delete, bulk import),
  Media (upload a binary field, import by URL), Channel (list, status, limits), Analytics
  (post, channel, export), Inbox (list, reply), Webhook Endpoint (list, create, delete, test).
- **Indrava Trigger**: registers an endpoint with `POST /webhooks` when the workflow is
  activated, checks the Standard Webhooks signature of every delivery (a bad one gets a 400),
  and deletes the endpoint on deactivation.

## Install

In n8n: Settings > Community Nodes > Install > `n8n-nodes-indrava`. For a self-hosted instance
without the UI: `npm install n8n-nodes-indrava` in `~/.n8n/nodes`.

## Credentials

Create an API key under Developers in the [Indrava app](https://app.indrava.net) and add an
"Indrava API" credential with the key. The base URL is `https://api.indrava.net` (no `/api/v1`);
change it only for a self-hosted instance. Scheduling and publishing need the `posts:publish`
scope; without it use Create, which saves a draft.

## 30-second quickstart

1. Add the **Indrava** node, resource Channel > List, run it, copy a channel id.
2. Add another **Indrava** node: Post > Create, paste the channel id, set Text.
3. Run it: a draft appears in the app. Use Schedule with a time to queue it for real.

`examples/` holds three workflows to import (Workflows > Import from file): RSS item to draft,
failed post to Slack, image URL to scheduled post.

## Notes

- `Analytics > Export` calls `GET /analytics/export`; an API that does not serve it answers 404.

## Links

- Docs: https://indrava.forumulate.com/docs/rest-api
- REST API (OpenAPI), SDKs, CLI, Zapier, Make and GitHub Action: https://github.com/IndravaPosting

## License

MIT
