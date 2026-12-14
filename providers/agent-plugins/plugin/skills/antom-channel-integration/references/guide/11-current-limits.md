# Current Limits and Integration Confirmations

This page records source-code facts and outstanding handoff questions, not features that have automatically been resolved.

| Item | Current status | Integration impact and action |
| --- | --- | --- |
| SDK artifact matching | AIS SDK 1.5.5 is bundled with its standalone consumer POM | Verify the artifact hash and APIs when reusing an existing project. Different builds can carry the same version |
| Sandbox recognition and Tracer | Transactions use `loadMode=2`. Notifications and browser callbacks use the first URL query `isSandbox`, default false | Preserve callback URLs. Verify downstream key lookups when Tracer propagation fails |
| Public callback URL preparation | The platform recognizes isSandbox but does not generate callback URLs or append the parameter automatically | Confirm the supplied/registered URL; the adapter only maps it without removing query parameters |
| Generated SPI | The skeleton contains selected operations only | Have the Skill implement field conversions, security and fixture tests from the institution protocol |
| Notification mapping | A typed protocol implementation per selected notification method, with its own matching rule and security override | Authenticate before validating and mapping. Follow the SPI’s declared standard notification or NotifyResponse contract |
| notifyReceivePayment | The SDK reserves this offline collection notification | The generator excludes its implementation until a platform entry is available |
| ACS browser callback | Platform `acsUrlCallback` handles GET, JSON POST and form POST | Map the challenge URL, method and parameters on `InitPaymentResponse`. See the [callback contract](07-notifications-and-callbacks.md#6-acs-browser-callback) |
| onlineBankUrlCallback | Platform GET `/{channelCode}/channel/urlCallback` handles online-bank browser returns | No adapter callback SPI. Use `notifyOnlineBankPayment` for asynchronous results |
| Vaulting / dispute notifications | SDK 1.5.5 declares consult/applyToken/revoke, notifyVaulting and notifyDispute; the dispute transaction service is absent | Nineteen business SPI methods have platform POST entries; register selected capabilities and confirm routing and institution contracts before UAT. Vaulting/dispute notifications return NotifyResponse directly without iPay forwarding |
| Card initialization and authorization | `authorize` starts 2D authorization, `initPayment` obtains 3DS challenge details, and `authenticateAuthorize` authorizes after authentication | Select the supported stages. The platform resolves each operation independently for the selected route key. Card-only adapters can omit the non-card `pay` method |
| Protocol route keys | DEFAULT and V1 through V9 are explicit ChannelRouteKey values | Call platform prepareRoute before mapping/signing; no implicit fallback or adapter-selected URL |
| Transparent information | Declared DTOs use transparentInfo and capability interfaces | Preserve unknown keys; same-call inheritance is not cross-operation persistence |
| Non-2xx | Platform HTTP retains error bodies. The full template defaults to 2xx | Override `acceptResponseStatus` only for documented business responses and verify their security before mapping |
| JSON template | The full template accepts `JSONObject` or null from `mapRequestBody` | Use `setRawBody` for exact text and platform transport for query or form values |
| Shared webhook | One channel-local UnifiedNotificationHandler verifies and identifies payment, capture, refund, cancellation or dispute events | Register the shared entry and each selected business notification. Disputes use the same typed SPI and local receipt as their dedicated path. Vaulting uses its dedicated path. |
| Institution notification ACK | Each business notification SPI can construct its HTTP reply | Override its build...Ack method for status, media type, headers and body; the default returns platform JSON |
| Raw payload/headers | String text and single-value header Map | Confirm preservation for byte-level verification and multi-value headers |
| Security algorithm enums | Signing, cipher and key-query catalogs differ | Check the [security reference](05-security.md) for algorithm and encoding compatibility |
| Key versions | Current valid material only; SDK cannot select historical versions | Confirm rotation windows and delayed-notification verification |
| Key value encoding | `SecurityKeyMaterial.value` preserves storage format and `codeType` may be absent | Verify the representation against the agreed format. Never guess the encoding |
| Parameter validation | SDK fields do not express every business condition | Derive conditional validation and negative tests from the institution contract |
| SOFABoot modules | Spring context isolation with shared classpath | Review dependency conflicts and static state |
| Domain control | Initial destination validation, not globally disabled redirects | Do not claim isolation of every network action |
| Asynchronous context | Routing depends on thread context | Do not switch threads for platform HTTP on your own |
| Example idempotency header | Not idempotency storage | Confirm institution idempotency and platform retry policy |
| SDK CacheService / MessageService | Interfaces remain; usable host implementations are not confirmed | Do not present them as delivered external integration services |
| aci CLI | Installed CLI, SDK and versioned templates | Run the bundled launcher or extract the standalone CLI ZIP; Java 8, macOS/Linux; Windows unverified |

Define institution idempotency headers and transparentInfo scope for each selected method; example headers and complete raw institution bodies are not default protocols.
For a platform-supplied generic scaffold, also check [scaffold differences](../baseline-scaffold.md).

These limits do not block every integration. Address or confirm only applicable scenarios; acceptance of basic card/non-card payments follows their actual capability scope.
