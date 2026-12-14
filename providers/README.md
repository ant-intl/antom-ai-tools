# Provider packages

Edit Skills in [skills](../skills/). Run `npm run sync-skills` before opening a PR. The sync job only copies Skills. Maintain MCP settings and manifests by hand in the packages below.

| Client | Package | MCP configuration |
| --- | --- | --- |
| Antigravity | [Antigravity plugin](antigravity/plugin/) | [mcp_config.json](antigravity/plugin/mcp_config.json) |
| Codex and Agent Plugins 1.0 clients | [Standard package](agent-plugins/plugin/) | [mcp.json](agent-plugins/plugin/mcp.json) |
| Claude Code | [Claude plugin](claude/plugin/) | [.mcp.json](claude/plugin/.mcp.json) |
| Cursor | [Cursor plugin](cursor/plugin/) | [mcp.json](cursor/plugin/mcp.json) |
| Gemini CLI | [Repository extension](../gemini-extension.json) | Inline in the extension manifest |

Keep the repository-level marketplace files and Gemini extension available for `antom agent setup`. The Codex marketplace name is `antom-ai-tools` and the plugin ID is `antom@antom-ai-tools`. Both Codex marketplace files point to the same standard package. Relative paths keep local and branch installs on the selected revision.
