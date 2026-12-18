# Antom for Grok Build Desktop (formerly Cursor)

Search Antom docs, prepare for merchant onboarding, integrate payments, and reconcile settlement reports.

## Getting Started

Open Customize and search for [Antom](https://cursor.com/marketplace/antom).
Install the reviewed marketplace release. Its version may differ from this
checkout. These instructions cover the desktop app. The new `grok` CLI has
not been verified with this package.

- **New to Antom?** [Register as an Antom merchant](https://s.antom.com/joinCursor) to create your merchant account and start onboarding. Existing merchants can sign in with their current account.
- **Try without an account first.** Follow the `antom-integration` skill to start with an anonymous sandbox. Keep the original claim link returned by `antom sandbox claim`. If you need a new account, register using the link above, then return to the original link to claim your sandbox.

## Contents

- `skills/antom-docs/`: Official documentation and FAQ search.
- `skills/antom-onboarding/`: Merchant onboarding guidance.
- `skills/antom-integration/SKILL.md`: Payment integration and troubleshooting.
- `skills/antom-reconciliation-expert/SKILL.md`: Antom settlement report
  retrieval, parsing, validation, and reconciliation skill.
- `.cursor-plugin/plugin.json`: Desktop plugin manifest.
- `rules/merchant-registration.mdc`: Registration, sandbox claims and safety guidance for Antom tasks.
- `mcp.json`: Hosted Antom MCP server connection.
- `assets/logo_antom.svg`: Plugin logo shown in the marketplace.

## Capabilities

- Choose the right Antom payment product (One-time Payments, Tokenized Payment,
  Subscription Payment).
- Select an integration mode: Payment Element, Checkout Page (hosted /
  embedded), or API-only (APM / bank card).
- Fetch the latest Antom online documentation before generating code.
- Validate signature, asynchronous notification, and exception handling against
  Antom integration security red lines.
- Retrieve, parse, validate, and analyze Antom settlement reports.
- Connect to the hosted Antom MCP server for additional tools and data sources.

## MCP Access

The plugin connects to the hosted Antom MCP endpoint at
`https://mcp.antom.com`.

Antom MCP is currently available to selected allowlisted merchants.

- Request MCP access: `pub_antom_integration_service@antom.com`
- Setup guide: [Antom MCP documentation](https://docs.antom.com/ac/ref/mcp)

After access is approved, an Antom account administrator must enable MCP access
in Antom Dashboard under **Settings > Team > MCP Access**. Test and Live mode
access are managed separately.

The desktop app handles authentication through the standard OAuth flow. Do not add
credentials or secrets to `mcp.json`.

## Example Prompts

```text
Help me choose the right Antom payment integration.
```

```text
Review my Antom payment flow for security issues.
```

```text
Generate Antom checkout integration code.
```

## Local Test

1. Use a clean desktop profile without an existing Antom installation.
2. Copy the entire plugin directory, including the hidden `.cursor-plugin`
   directory, to `~/.cursor/plugins/local/antom/`. Use real files and check
   that `.cursor-plugin/plugin.json` sits directly under `antom/`.
3. Restart the app. Compare the displayed version with the manifest and
   check for the four skills, one rule and the Antom MCP entry.
4. Ask for a merchant registration link. Compare it with Getting Started.
   Ask for a payment debugging example and check that it logs only safe
   metadata. Both checks can be done without credentials or live payments.

## License

MIT. See [LICENSE](https://github.com/ant-intl/antom-ai-tools/blob/main/LICENSE).
