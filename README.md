# Antom AI Tools

**English** · [📖 阅读中文版](README.zh-CN.md)

Antom AI Tools includes **five Agent Skills** for integrating payments, testing transactions, and reconciling settlements. Your assistant can guide you through **Antom CLI** setup and use it to perform tasks. **Antom MCP** provides optional access to selected operations.

## Available Skills

<a id="skill-guides"></a>
<a name="antom-integration"></a>
<a name="antom-reconciliation-expert"></a>
<a name="antom-channel-integration-aci"></a>

| Skill | What it does | Try asking your assistant |
|---|---|---|
| [antom-integration](skills/antom-integration/SKILL.md) | Choose a payment flow, generate code, and troubleshoot errors | Add Antom Checkout Page to my Java project. |
| [antom-docs](skills/antom-docs/SKILL.md) | Search official guides, FAQs, and API references | Which fields does the refund API require? Link to the official reference. |
| [antom-onboarding](skills/antom-onboarding/SKILL.md) | Check requirements, prepare documents, and track applications | What documents do I need to start accepting payments? |
| [antom-reconciliation-expert](skills/antom-reconciliation-expert/SKILL.md) | Verify settlement amounts and analyze fees | Find discrepancies in this settlement detail report. |
| [antom-channel-integration](skills/antom-channel-integration/SKILL.md) | Build AIS Java channel adapters for acquirers and payment providers so Antom can call their APIs | Build an AIS channel adapter from our API documentation, including field mapping, result code mapping, encryption, decryption, signature generation and verification, and package it as a deployable JAR. |

[Sandbox test cards](https://docs.antom.com/ac/ref/card.md) · [Test wallet](https://docs.antom.com/ac/ref/testwallet.md) · [Channel integration CLI](skills/antom-channel-integration/scripts/aci-cli/README.md) · [Channel workbench](skills/antom-channel-integration/references/workbench.md)

## Antom CLI

Use Antom CLI to test integrations in the sandbox, troubleshoot requests, and reconcile transactions. **`antom payments` is for sandbox testing only.** For live payments, captures, and refunds, use the Antom API or SDK in your application.

The table lists common commands. Run `antom --map` to see the full command tree for your installed version.

| Task | Common commands |
|---|---|
| Set up your AI assistant and sign in to your merchant account | `antom agent setup`, `antom login` |
| Create or reuse a test sandbox | `antom sandbox create` |
| Test payments, captures, cancellations, refunds, payment method storage, authorization, subscription billing, and webhooks in the **sandbox** | `antom payments`, `antom vaults`, `antom authorizations`, `antom billing`, `antom notification` |
| Diagnose a payment request by request ID | `antom integration diagnose` |
| Look up transaction details and get reconciliation file download links | `antom report transaction-detail`, `antom report download-list` |

`antom report` queries sandbox data by default. To check live transactions or retrieve live reports, use an authorized merchant account and add `--live` to each report query. See the [Antom CLI guide](https://docs.antom.com/ac/ref/antom_cli).

### Antom MCP Server

In clients that support MCP, your assistant can check payment and refund status, diagnose failed requests, and retrieve report download links.

[Antom MCP](https://docs.antom.com/ac/ref/mcp) currently requires allowlisting. Complete OAuth in your client. Test and Live permissions are separate. Check your connection for available tools.

<a id="install-from-github"></a>

## Platform Support and Installation

Send this prompt to your AI assistant or choose your platform in the table below.

> Read https://docs.antom.com/ac/ref/agent-setup and check my environment. Help me set up the Antom plugin for this platform. If I need Antom CLI, walk me through installing and verifying it.

Enter commands starting with `/` in the platform’s chat. Run all other commands in a terminal. For multiple commands, follow the order shown.

| Platform | Installation command | Official marketplace |
|---|---|---|
| Cursor | `/add-plugin antom-integration` | [Cursor Marketplace](https://cursor.com/marketplace/antom) |
| Gemini CLI | `gemini extensions install https://github.com/ant-intl/antom-ai-tools` | [Gemini CLI Extensions](https://geminicli.com/extensions/) |
| Codex / ChatGPT | `codex plugin marketplace add ant-intl/antom-ai-tools`<br>`codex plugin add antom@antom-ai-tools` | [ChatGPT Plugins](https://chatgpt.com/plugins/plugins_6a96e1a333088191a3d94d8e5d379c10) |
| Claude Code | `/plugin marketplace add ant-intl/antom-ai-tools`<br>`/plugin install antom@antom` | — |
| Qoder CLI | `qodercli plugins marketplace add ant-intl/antom-ai-tools`<br>`qodercli plugins install antom@antom` | [Qoder Marketplace](https://qoder.com/zh/marketplace/plugin?id=d799dcef-1fe5-4fd8-81fd-5e41dcfd4fa7) |
| Antigravity | *Coming soon* | — |

We recommend installing directly from GitHub to get the latest plugin and skills. Updates may take longer to appear in official marketplaces. See the [Antom AI Tools documentation](https://docs.antom.com/ac/ref/ai-tools) for platform support.

## Portable Agent Plugin

Codex and [Agent Plugins 1.0](https://agent-plugins.org/) clients share the [Antom package](providers/agent-plugins/plugin/). Select Git repository `ant-intl/antom-ai-tools` and subdirectory `providers/agent-plugins/plugin`. For clients that require a local directory, load that folder from a checkout.

If you previously loaded the repository root, switch to this subdirectory. The portable plugin name changed from `antom-ai-tools` to `antom`. Codex install commands stay the same. The package contains its own [manifest](providers/agent-plugins/plugin/plugin.json), [Skills](providers/agent-plugins/plugin/skills/), and MCP configuration. Your client manages authorization.

The package [mcp.json](providers/agent-plugins/plugin/mcp.json) sets the Streamable HTTP endpoint to `https://mcp.antom.com`. Keep credentials out of this file. Skills remain available without MCP.

## Local development and verification

<details>
<summary>Show local installation and verification steps by platform</summary>

For **Cursor**, copy the plugin from the working copy and restart Cursor (2.6 or later). The repository marketplace configuration is [`.cursor-plugin/marketplace.json`](.cursor-plugin/marketplace.json).

```bash
cp -R providers/cursor/plugin ~/.cursor/plugins/local/antom
```

For **Claude Code**, point the marketplace at the working copy and validate the plugin. The marketplace configuration is [`.claude-plugin/marketplace.json`](.claude-plugin/marketplace.json).

```text
/plugin marketplace add /absolute/path/to/antom-ai-tools
```

```bash
claude plugin validate .
```

The [Codex marketplace](.agents/plugins/marketplace.json) points to the [standard package](providers/agent-plugins/plugin/).

For **Antigravity**, validate and install the native plugin package from the working copy (`providers/antigravity/plugin`).

```bash
agy plugin validate --strict ./providers/antigravity/plugin
agy plugin install ./providers/antigravity/plugin
agy plugin list --json
```

For **Gemini CLI**, validate and link the working copy.

```bash
gemini extensions validate .
gemini extensions link .
```

Restart Gemini CLI after linking, then check that it can find the extension and its Skills.

```text
/extensions list
/skills list
```

</details>

## Community & Support

- Follow the [installation and Sandbox tutorials](https://github.com/ant-intl/antom-ai-tools/discussions/categories/tutorials-best-practices).
- Ask integration questions in [Q&A](https://github.com/ant-intl/antom-ai-tools/discussions/categories/q-a).
- Suggest new Skills or use cases in [Ideas](https://github.com/ant-intl/antom-ai-tools/discussions/categories/ideas).
- Share what you built in [Show and tell](https://github.com/ant-intl/antom-ai-tools/discussions/categories/show-and-tell).
- Browse all [Antom AI Tools Discussions](https://github.com/ant-intl/antom-ai-tools/discussions).

For technical support, contact Antom Technical Service at `TechnicalService@antom.com`.

If Antom AI Tools helps you, consider starring the repository to follow future updates.

## License

MIT — see [`LICENSE`](LICENSE).

The `antom-channel-integration` Skill and its ACI CLI retain their [Apache-2.0 license](skills/antom-channel-integration/scripts/aci-cli/THIRD-PARTY-NOTICES.md#component-license). CLI dependencies retain their own [third-party notices](skills/antom-channel-integration/scripts/aci-cli/THIRD-PARTY-NOTICES.md). AIS SDK is included with the Skill and CLI distributions. Institution protocols and other platform libraries retain their own rights.
