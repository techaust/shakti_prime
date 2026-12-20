# Claude Code tooling: connections and sign-in

How each plugin and MCP server that `.claude/tooling.json` requires is connected on the owner's PC, and how to bring one back when it drops. The rules (never install without the go-ahead, credentials never in the repository, the check at session start) are in [CLAUDE.md](../../CLAUDE.md#claude-code-tooling). Last reviewed 19-12-2026; a sign-in that has lapsed shows as a failed connection at the start of a session.

## On the PC only
Every plugin and MCP server below is signed in on the owner's PC (the claude.ai account's directory plugins, `.mcp.json`, user-scope servers and the PC's credentials). A Claude Code cloud session has none of them, and nothing is installed there; its session-start hook says so ([hybrid §2](hybrid.md#2-what-a-cloud-session-has-and-lacks)). A new PC is set up from [tools/pc-setup/README.md](../../tools/pc-setup/README.md).

What a cloud session has of this list: the skills committed in `.claude/skills/` (the project's and the five vendored coding skills of the `vercel-agent-skills` row), and `gh`, signed in as the owner through the cloud's GitHub proxy. So the steps that need a tool here (the hosted look-ups, the migration count, Context7) run on the PC.

## Tools by phase
| Tool | Kind | Phase | Sign-in |
|---|---|---|---|
| supabase | plugin | 0 | Supabase sign-in; also registered at user scope |
| context7 | plugin | 0 | Optional `CONTEXT7_API_KEY` for higher rate limits |
| frontend-design | plugin | 0 | None |
| security-guidance | plugin | 0 | None |
| upstash | plugin | 0 | Upstash account; also registered at user scope, read-only by the owner's choice |
| github | plugin | 0 | A personal access token (see GitHub below) |
| shadcn | MCP (`.mcp.json`) | 0 | None |
| vercel-agent-skills | skills (`.claude/skills`): the five kept, `vercel-react-best-practices`, `vercel-composition-patterns`, `vercel-react-native-skills`, `web-design-guidelines` and `writing-guidelines`, installed by name (`--skill`) | 0 | None |
| playwright | plugin | 1 | None |
| sentry | plugin | 1 | Sentry sign-in (organisation `shakti-supreme`) |
| aws-mcp | MCP (user scope); it serves the AWS skills on demand through its `retrieve_skill` tool | 1 | `aws login --profile shakti-read`, as the read-only IAM user (`ReadOnlyAccess`, console sign-in only); the server reads only that profile (`AWS_PROFILE=shakti-read`) |
| expo | plugin | 4 | Expo account |

Supabase, Upstash, Sentry and Security Guidance are enabled on the owner's claude.ai Team account; context7, frontend-design, github and playwright are installed on the PC at user scope; Expo is enabled on the account when Phase 4 starts. The SessionStart hook cannot see account plugins, so it always lists them as "to confirm"; confirm them with the plugin listing tool.

## Connection notes
- **GitHub:** the plugin has no browser sign-in. It sends a fine-grained personal access token, limited to this repository, from the Windows user variable `GITHUB_PERSONAL_ACCESS_TOKEN`; an unset variable shows as HTTP 400. When the repository moves to the client's organisation, a new token is needed. `gh` is signed in as `techaust` on the PC; in a cloud session it reaches GitHub through the cloud's proxy as the owner.
- **Sentry and Expo** are signed in.
- **One copy of each server:** Upstash and Supabase run from the user-scope servers, Sentry and Expo from their plugins; the Supabase, Upstash and aws-core plugins' own servers are switched off for this project in `/mcp` (stored as `disabledMcpServers` under the project in `~/.claude.json`), since a second copy adds its whole tool list to every turn of every session ([models-and-usage §6](models-and-usage.md#6-habits-that-save-usage-on-any-model)).
- **Switched off for this project** in the PC's `.claude/settings.local.json`: the cloudflare and aws-core plugins (`enabledPlugins`), the claude.ai connectors (`disableClaudeAiConnectors`), the skills synced from the claude.ai account (`syncClaudeAiSkills: false`), and `vercel-react-native-skills` until Phase 4 (`skillOverrides`). `skillOverrides` does not reach a plugin's skills, which go on or off only with the whole plugin, so the Upstash and Sentry plugins also load their skills for products this stack does not use.
- **AWS:** `aws-mcp` runs through `uvx` with the profile `shakti-read`, which `aws login --profile shakti-read` signs in as the read-only IAM user (region `ap-south-1`); the owner makes that user when the trial (ND5) starts, and until then the server does not connect. Its install line is `claude mcp add --scope user aws-mcp -e AWS_PROFILE=shakti-read -- uvx mcp-proxy-for-aws@latest https://aws-mcp.us-east-1.api.aws/mcp`. No IAM user's access key is made or kept. The admin profile `shakti` is the owner's own, for the trial's and production's steps in a PowerShell window, and no agent's tool reads it. The AWS CLI must be 2.39.4 or later, since `aws amplifygen3` needs a version newer than 2.39.3 ([tools/pc-setup](../../tools/pc-setup/README.md) step 7). On Python newer than PyYAML's Windows wheels, the Windows user variable `PYYAML_FORCE_LIBYAML=0` lets `uvx` build the proxy without a C++ compiler.
- **Supabase and Upstash** hold no project of the BOS until stack A's accounts open ([DECISIONS](../11-decisions.md), 19-12-2026), so these connections may stay signed out until the trial (ND5). The project has no Vercel tool.
- **Context7** was signed in again on 03-10-2026; a session started before a sign-in cannot see it until it is reopened.
- **shadcn**, **playwright** and **aws-mcp** can time out at start and come back on the next start.
- A server that shows "Connection closed" is missing its stdio command: check the plugin's `.mcp.json` under `~/.claude/plugins/synced/`.

## Signing a server in again
The desktop chat cannot run an OAuth sign-in. The owner authorises a server from the desktop app's menu, then reopens the session (the labels below follow the app at the time of writing; if a screen names a step differently, the setting is the same):
1. Open the Claude desktop app and click the settings icon (the gear).
2. Open *Connectors* (or *Developer*, for a server from `.mcp.json`) and click the server's name.
3. Click *Connect* (or *Authenticate*) and finish the sign-in in the browser window that opens.
4. Close the session and start a new one; a session that was open during the sign-in cannot see the server.

From a terminal the same is `claude`, then `/mcp`, then *Authenticate*; a plugin's server can also be authorised on claude.ai.
