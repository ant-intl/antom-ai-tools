# Antom

Integrate Antom payments, search official Antom documentation, prepare for merchant onboarding, build AIS channel adapters, and reconcile settlement reports directly in Antigravity.

## Getting Started

- **New to Antom?** [Register as an Antom merchant](https://s.antom.com/joinAntigravity) to create your merchant account and start onboarding (existing Antom merchants can sign in with their current account).
- **Try without an account first**: Follow the `antom-integration` skill to start with an anonymous sandbox. When claiming your sandbox later, keep the original claim link returned by `antom sandbox claim` (new users register via the link above first, then return to the claim link).

## Included Skills

| Skill | Description |
| --- | --- |
| `antom-integration` | Select payment products and integration modes (One-time Payments, Tokenized Payment, Subscription/Billing, Payment Element, Checkout Page, API-only), generate integration code, test in sandbox, and troubleshoot errors. |
| `antom-docs` | Search and read official Antom documentation, FAQs, and API references via `antom docs`. |
| `antom-onboarding` | Understand Antom merchant onboarding requirements, prepare application materials, and track application progress. |
| `antom-reconciliation-expert` | Parse, validate, and analyze Antom Settlement Detail reports (`.csv` / `.xlsx`), and retrieve reports online with an authenticated Antom CLI. |
| `antom-channel-integration` | Build, test, and package institution-side AIS Java channel adapters with the bundled ACI CLI and local workbench. |

## Antom MCP Server

This plugin declares the hosted Antom MCP server over Streamable HTTP:

- **Endpoint**: `https://mcp.antom.com`
- **Authentication**: Client-managed OAuth 2.0 (no credentials are stored in the plugin package)
- **Access**: The Antom MCP server is currently available through an allowlist rollout. See the [Antom MCP documentation](https://docs.antom.com/ac/ref_zh-cn/mcp) for access application details. If MCP access is not enabled yet, all bundled Skills remain usable.

## Prerequisites

- **Antom CLI (`antom`)**: Required for `antom-docs` and online report retrieval in `antom-reconciliation-expert`. See the [Antom CLI setup guide](https://docs.antom.com/ac/ref/agent-setup.md).
- **Local toolchains (channel adapters only)**: `antom-channel-integration` uses Node.js 20+ for the local workbench and Java 8+ / Maven 3.6.3+ for building adapter projects.

## Example Prompts

- `Find the official Antom refund API reference`
- `What information do I need for Antom merchant onboarding?`
- `Help me choose an Antom payment integration`
- `Validate the settlement amounts in my Settlement Detail report and highlight discrepancies`

## Support

- Documentation: [docs.antom.com](https://docs.antom.com)
- GitHub Discussions: [ant-intl/antom-ai-tools/discussions](https://github.com/ant-intl/antom-ai-tools/discussions)
- Technical Service: `TechnicalService@antom.com`
