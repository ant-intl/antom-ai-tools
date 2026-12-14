# AIS Channel Adapter Integration Guide

This guide is for external adapter developers, platform engineers assembling channel modules, and development-assisting LLMs. Its goal is to turn an institution protocol into callable, verifiable and deliverable Java SPIs, not to create another gateway or HTTP server.

## Applicability

- AIS SDK: `com.alipay.iacqintegrationhub:common-sdk:1.5.5`; contract baseline: iacqintegrationhub kicc-channel-integration commit 645c9e5, reviewed 2026-12-09. Invocation context, route keys and declared transparentInfo follow this artifact. Identical versions do not guarantee identical artifacts; see [maintenance](12-evidence-and-maintenance.md) for source, review scope and checksums.
- Implementation instructions default to ACI template 0.2.0. The Skill bundles AIS SDK 1.5.5 and its standalone consumer POM in scripts/aci-cli/sdk/; no separate SDK setup is needed.
- The catalog lists 20 business SPI methods across six interfaces, including 19 with dedicated platform entries. UnifiedNotificationHandler also connects supported transaction and dispute events to one shared webhook. Confirm platform invocation, channel registration and adapter implementations separately.
- The runnable CLI and matching SDK are bundled. Start the local workbench or run the installed CLI launcher. The platform reserves notifyReceivePayment. It handles ACS and online-bank browser callbacks itself.
- Implementation facts come from code. Integration rules are engineering requirements for delivery. Examples are not real institution protocols.
- Field tables describe Java types, inheritance, original JavaDoc and defaults, not an approved business JSON Schema. Do not infer undeclared requiredness, lengths or enum conditions.

See [payment field definitions](reference/payment-sources.md) and [refund field definitions](reference/refund-sources.md) for business meaning, population rules and formats.

## Choose a reading path

| Role/task | Recommended order |
| --- | --- |
| First-time integrator | [System purpose](01-system-and-boundaries.md) → [flows](02-flows.md) → [setup and selection](03-start-and-tailor.md) → selected SPI |
| Field mapping | [Mapping and result codes](04-mapping-and-results.md) → [SPI index](reference/spi/README.md) → [shared models](reference/models/README.md) |
| Signing, verification or encryption | [Security integration](05-security.md) → [security contracts](reference/security.md) → institution test vectors |
| Reading channel, merchant and environment | [Invocation context](reference/context.md) → [test identity simulation](../TESTING.md) |
| Addresses, sandbox or HTTP properties | [Domains, sandbox and HTTP](06-routing-and-http.md) → [HTTP contracts](reference/http.md) |
| Notifications/browser callbacks | [Notifications and callbacks](07-notifications-and-callbacks.md) → selected notification SPI |
| Acquirer billing and reconciliation | [Settlement file format](settlement-file.md) for the daily CSV, its fields and examples |
| Platform assembly and rollout | [Platform handoff](09-platform-handoff.md) → [testing and delivery](08-testing-and-delivery.md) |
| LLM/Agent | [Skill entry point](../../SKILL.md) → [implementation workflow](../implementation-workflow.md) for code tasks → selected [SPI method](reference/spi/README.md) → linked models → applicable business notes; query machine contracts only for the selected types |

## Five essential facts

Platform fields are documented by actual lifecycle stage: guaranteed fields are marked as platform-injected and always present. Fields that are inapplicable, populated later or retained by the adapter are described separately. See [platform-provided fields](reference/spi/README.md#platform-provided-fields).

1. An adapter is a plain JAR in the Spring context of a platform channel SOFABoot module, not a standalone application.
2. Adapters validate/map fields, implement institution message security and convert business results; all institution HTTP uses platform services.
3. The platform selects channel identity, egress domain/path and sandbox routes. Adapters do not choose production or sandbox servers.
4. SDK method declaration, Java override, platform registration and HTTP reachability are four separate conditions.
5. The CLI wires the selected SPIs. Complete their protocol mappings in `customize/api` and any enabled security hooks, then verify the real SPI with independent test cases.

## Organization and evidence

Each topic covers one concern. Per-method contracts have separate input/output tables, while shared model pages maintain nested objects.
[Current limits](11-current-limits.md) centralizes incomplete capabilities instead of hiding them in footnotes.
[Evidence and maintenance](12-evidence-and-maintenance.md) records source baselines, update procedures and validation rules.

This directory remains self-contained when copied to an external project and does not require internal Yuque login. Do not put private institution protocols, real mappings, production keys or merchant data in public documentation.
