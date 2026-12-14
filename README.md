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
| [antom-channel-integration](skills/antom-channel-integration/SKILL.md) | Build and test AIS channel adapters | Generate a channel adapter project for payments and refunds. |

[Sandbox test cards](https://docs.antom.com/ac/ref/card.md) · [Test wallet](https://docs.antom.com/ac/ref/testwallet.md) · [Channel integration CLI](skills/antom-channel-integration/scripts/aci-cli/README.md) · [Channel workbench](skills/antom-channel-integration/references/workbench.md)

## Antom CLI

Describe a task to your AI assistant or use the CLI directly in a terminal or script. For example, ask your assistant to simulate a sandbox payment notification and check whether your app updates the order status correctly.

| Task | What you can do | Commands |
|---|---|---|
| Agent setup | Install plugins or skills and check installation status | `antom agent setup` |
| Accounts and sandboxes | Sign in, switch accounts, and create or find a sandbox | `antom login`, `antom sandbox` |
| Payments and refunds | Create sessions, initiate, capture or cancel payments, issue refunds, and check results | `antom payments` |
| Payment methods and authorization | Save payment methods and manage authorizations | `antom vaults`, `antom authorizations` |
| Subscriptions and billing | Manage customers, products, prices, subscriptions, invoices, and usage-based billing | `antom billing` |
| Testing and troubleshooting | Simulate and listen for sandbox notifications and diagnose integration requests | `antom notification`, `antom integration diagnose` |
| Reports and reconciliation | List available reports and retrieve transaction details | `antom report` |

Run `antom --map` to see all commands in your installed version or read the [Antom CLI guide](https://docs.antom.com/ac/ref/antom_cli).

### Antom MCP Server

In clients that support MCP, your assistant can also check payment and refund status, diagnose failed requests, and retrieve report download links. For example, use MCP to check a refund’s progress and the CLI to issue a refund.

[Antom MCP](https://docs.antom.com/ac/ref/mcp) currently requires allowlisting. Complete OAuth in your client. Test and Live permissions are separate. Check your connection for available tools.

<a id="install-from-github"></a>

## Platform Support and Installation

Send this prompt to your AI assistant or choose your platform in the table below.

> Read https://docs.antom.com/ac/ref/agent-setup and check my environment. Help me set up the Antom plugin for this platform. If I need Antom CLI, walk me through installing and verifying it.

| Platform | Command-line installation | Marketplace or other options |
|---|---|---|
| Cursor | **One command** in Cursor chat<br>`/add-plugin antom-integration` | Install **Antom** from the [Cursor Marketplace](https://cursor.com/marketplace/antom). |
| Gemini CLI | **One command** in a terminal<br>`gemini extensions install https://github.com/ant-intl/antom-ai-tools` | Search for `antom-ai-tools` in the [Gemini CLI extension gallery](https://geminicli.com/extensions/) and copy the install command. |
| Codex CLI / ChatGPT desktop (Codex) | **Two commands** in a terminal, in order<br>`codex plugin marketplace add ant-intl/antom-ai-tools`<br>`codex plugin add antom@antom-ai-tools` | To install in the desktop app, run the first command to add the marketplace, restart the app, then choose **Antom AI Tools** in the Plugins Directory and install **Antom**. |
| Claude Code | **Two commands** in a Claude Code session, in order<br>`/plugin marketplace add ant-intl/antom-ai-tools`<br>`/plugin install antom@antom` | After adding the marketplace, you can also open `/plugin` and install `antom` from the `antom` marketplace. |
| Qoder CLI | **Two commands** in a terminal, in order<br>`qodercli plugins marketplace add ant-intl/antom-ai-tools`<br>`qodercli plugins install antom@antom` | Qoder uses the same Antom marketplace as Claude Code. To test a local checkout, replace `ant-intl/antom-ai-tools` with the absolute path to the repository root. |
| Antigravity | **Remote installation by command coming soon** | For now, download the repository and follow “Local development and verification” below to install the [local plugin](providers/antigravity/plugin/). |
| Other Agent Plugins 1.0 clients | Depends on the client | Use repository `ant-intl/antom-ai-tools` and plugin directory [`providers/agent-plugins/plugin`](providers/agent-plugins/plugin/). |

Available features may vary by platform and version. See the [Antom AI Tools documentation](https://docs.antom.com/ac/ref/ai-tools).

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
