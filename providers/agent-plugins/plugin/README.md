# Antom

Load this directory as the Agent Plugins 1.0 package. For Git installs, select `providers/agent-plugins/plugin` in `ant-intl/antom-ai-tools`. Clients that only accept a local plugin folder can load this directory from a checkout.

Codex users can install from the repository marketplace.

```sh
codex plugin marketplace add ant-intl/antom-ai-tools
codex plugin add antom@antom-ai-tools
```

The package includes [Skills](skills/) and an optional [Antom MCP connection](mcp.json). Complete OAuth in your client if you have access. No credentials belong in the package.
