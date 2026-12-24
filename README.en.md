# PingCode MCP

[简体中文](README.md) · [MIT](LICENSE) · [Security](SECURITY.md)

A community stdio server for the PingCode cloud API. Ask your assistant to list bugs assigned to you, inspect a work item and its comments, or check the current state before handing a fix to QA. Six tools are read-only. A seventh, optional tool updates a single state.

## Quick start

Install Node.js 22 or later. Create a personal access token in PingCode under your avatar → Access tokens. Grant read access to your profile, projects and work items. Pass it as `PINGCODE_TOKEN` through your MCP client's secret manager. Keep secrets out of shared settings.

```json
{
  "mcpServers": {
    "pingcode": {
      "command": "npx",
      "args": ["-y", "https://codeload.github.com/ekent/pingcode-mcp/tar.gz/refs/tags/v1.3.0"]
    }
  }
}
```

Restart the client and ask it to call `projects`. Try “Find my open bugs, then summarize DEMO-123 with its comments. Do not change anything.”

## Authentication

For enterprise access, supply both `PINGCODE_CLIENT_ID` and `PINGCODE_CLIENT_SECRET` from a Client Credentials application. Set `PINGCODE_MEMBER_ID` for the `mine` filter. Tokens are cached in memory and renewed on demand within 24 hours of expiry or once after a 401. No scheduled jobs run. If both credential types are provided, personal access wins unless you set `PINGCODE_AUTH=enterprise`.

## Tools

- `projects` lists visible projects. Use the returned project ID in `workitems` to filter by project, type, assignee, state, priority, sprint or keywords. Set `mine=true` for your assignments. Pages start at zero, with up to 50 results per page.
- `workitem` accepts a key such as DEMO-123 or an internal ID. Use the internal ID as `workitem_id` for `comments` and `attachments` (metadata only).
- `workitem_states` returns the current state and the state scheme. PingCode enforces workflow rules.
- `update_workitem_state` requires `PINGCODE_ALLOW_WRITE=true` and work item write permission. Restart after changing the setting, including when upgrading from earlier versions. Supply `key`, `expected_state` and `target_state` using exact state names. Closed targets are blocked. The server checks before writing and verifies afterward. This is not atomic, so check the work item before retrying an uncertain result.

## Local installation

Clone the repository and run `npm ci --ignore-scripts`. Configure your client to launch `node` with the absolute path to `server.mjs`. Run `npm test` offline or `npm run test:live` with credentials and at least one work item assigned to you. The live test only reads data. Contributions with offline tests and fictional examples are welcome.
