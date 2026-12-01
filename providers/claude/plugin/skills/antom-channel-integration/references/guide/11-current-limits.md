# Current Limits and Integration Confirmations

This page records source-code facts and outstanding handoff questions, not features that have automatically been resolved.

| Item | Current status | Integration impact and action |
| --- | --- | --- |
| SDK artifact matching | ACI template 0.2.0 includes AIS SDK 1.5.5 JAR and standalone consumer POM | Use the bundled files; verify actual APIs and artifact hashes |
| Sandbox recognition and Tracer | Transactions use loadMode=2; notifications and ACS use URL isSandbox, default false. Tracer preparation/marking failures warn and continue | Preserve complete callback URLs; verify downstream services such as keys that rely on propagation; a sandbox domain alone is not end-to-end isolation |
| Public callback URL preparation | The platform recognizes isSandbox but does not generate callback URLs or append the parameter automatically | Confirm the supplied/registered URL; the adapter only maps it without removing query parameters |
| Generated SPI | The generated skeleton exposes the selected SPI | Implement the institution's field conversions, protocol rules and tests in source, optionally with help from the Skill |
| Notification mapping | A typed protocol implementation per selected notification method, with its own matching rule and security override | Authenticate before validating and mapping. Follow the SPI’s declared standard notification or NotifyResponse contract |
| notifyReceivePayment | The SDK reserves this offline collection notification | The generator excludes its implementation until a platform entry is available |
| ACS browser callback | Platform-owned flow; callback SPI removed and DTOs relocated to sdk.api.gateway | No adapter callback service or callback operation constants are generated |
| onlineBankUrlCallback | Removed from the SDK; no current platform entry point | Do not generate an implementation or reuse the ACS URL |
| Vaulting / dispute notifications | SDK 1.5.5 declares consult/applyToken/revoke, notifyVaulting and notifyDispute; the dispute transaction service is absent | Nineteen business SPI methods have platform POST entries; register selected capabilities and confirm routing and institution contracts before UAT. Vaulting/dispute notifications return NotifyResponse directly without iPay forwarding |
| Card initialization and authorization | `authorize` starts 2D authorization, `initPayment` obtains 3DS challenge details, and `authenticateAuthorize` authorizes after authentication | Select the supported stages. The platform resolves each operation independently for the selected route key. Card-only adapters can omit the non-card `pay` method |
| Protocol route keys | DEFAULT and V1 through V9 are explicit ChannelRouteKey values | Call platform prepareRoute before mapping/signing; no implicit fallback or adapter-selected URL |
| Transparent information | Declared DTOs use transparentInfo and capability interfaces | Preserve unknown keys; same-call inheritance is not cross-operation persistence |
| Non-2xx | Platform HTTP retains response; CLI template throws early | Adjust adapter template when institution error-body mapping is required |
| JSON template | mapRequestBody requires JSONObject | Explicit template changes for non-JSON protocols; do not create another HTTP client |
| Shared webhook | One channel-local UnifiedNotificationHandler verifies and identifies payment, capture, refund, cancellation or dispute events | Register the shared entry and each selected business notification. Disputes use the same typed SPI and local receipt as their dedicated path. Vaulting uses its dedicated path. |
| Institution notification ACK | Each business notification SPI can construct its HTTP reply | Override its build...Ack method for status, media type, headers and body; the default returns platform JSON |
| Raw payload/headers | String text and single-value header Map | Confirm preservation for byte-level verification and multi-value headers |
| Security algorithm enums | Independent catalogs: 16 sign, 12 cipher and 48 queryKey entries | Check the security reference; enum presence alone is not compatibility |
| Key versions | Current valid material only; SDK cannot select historical versions | Confirm rotation windows and delayed-notification verification |
| Key value encoding | Returned unchanged without codeType | Confirm stored material format; do not guess |
| Parameter validation | Mostly plain SDK fields; template validation is illustrative | Complete protocol and requiredness conditions in mapping documents |
| SOFABoot modules | Spring context isolation with shared classpath | Review dependency conflicts and static state |
| Domain control | Initial destination validation, not globally disabled redirects | Do not claim isolation of every network action |
| Asynchronous context | Routing depends on thread context | Do not switch threads for platform HTTP on your own |
| Example idempotency header | Not idempotency storage | Confirm institution idempotency and platform retry policy |
| SDK CacheService / MessageService | Interfaces remain; usable host implementations are not confirmed | Do not present them as delivered external integration services |
| aci CLI | Installed CLI, SDK and versioned templates | Run the bundled launcher or extract the standalone CLI ZIP; Java 8, macOS/Linux; Windows unverified |

Define institution idempotency headers and transparentInfo scope for each selected method; example headers and complete raw institution bodies are not default protocols.
For a platform-supplied generic scaffold, also check [scaffold differences](../baseline-scaffold.md).

These limits do not block every integration. Address or confirm only applicable scenarios; acceptance of basic card/non-card payments follows their actual capability scope.
