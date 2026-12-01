# Reference Baseline and Maintenance

## Current baseline

- The contract review on 2026-11-26 covered the bundled AIS SDK 1.5.5 and the adapter scaffold shipped with this Skill.
- The SDK catalog covers 131 types and 20 business notification or transaction methods. Nineteen have dedicated POST entries. The shared webhook has a separate verified-event dispatch contract. The six business interfaces and UnifiedNotificationHandler have distinct roles.
- The bundled common-sdk 1.5.5 uses a provided dependency in generated projects. The platform owns per-branch URL and sandbox selection. The adapter owns message conversion, signature verification and institution acknowledgments.

Bundled SDK SHA-256: `7685f8e399588b514ac69007e84f61c02dc6fa6d89b362742c9007178135a8de`. Consumer POM: `edf1c5dc825e96d014c5a2752b49f5621a4354da9e94d9f9d8889a5c3e2fc794`. These identify the verified artifacts, not a permanent allowlist for future valid builds. Both files are included with the source Skill and CLI distributions.

The `artifactBaseline` section of [contracts.json](reference/contracts.json) records the JAR and consumer POM checksums, plus an aggregate of the source-file hashes in the catalog. Compare the artifact checksums when updating the Skill and refresh the catalog and field notes together.

Earlier SDK releases removed the dispute transaction service, added the separate initialization/authorization methods and explicit protocol routing, and replaced obsolete extension fields with declared `transparentInfo` capabilities. Existing workbench flows retain historical material but must regenerate when their SDK artifact checksum differs, including a different artifact still labeled 1.5.5, and reconfirm delivery/UAT readiness. SDK 1.5.5 also supports the online-bank notification through its dedicated and shared webhook paths. Non-card pay is optional. Existing classes that override pay keep that implementation. Java sources that assigned lambdas to PaymentService need an explicit implementation when recompiled because the interface now has no abstract methods. Recompile old adapters; a matching package name or an old generation record does not establish compatibility.

Earlier artifacts labeled 1.5.2 may lack the added APIs. The CLI first checks for ChannelRequestContext; generated compilation and structure tests verify the fields. generation-lock.json records JAR/POM hashes, and package checks Maven's actual resolved artifacts. Do not edit the lock to conceal inconsistent cached artifacts.

Earlier 1.5.2 artifacts may also retain the removed callback SPI and its former DTO packages. The current ACS DTOs are platform gateway types, not adapter callback contracts. Do not generate callback implementations from an older local snapshot.

Adding PaymentNotifyRequest fields also changes its Lombok all-arguments constructor signature. Examples use builders or setters. Recompile and validate existing adapters; replacing a same-version JAR alone does not prove binary compatibility. Future platform deliveries should use distinct version numbers to avoid overwriting artifacts at identical coordinates.

## Content organization

SPI pages describe methods and applicable flows, model pages maintain business types, security.md covers security services, and contracts.json supports machine lookup.
Update related pages when changing types; do not duplicate the full catalog throughout the documentation.

This package covers responsibilities, APIs, mapping, security, routing, testing and delivery needed for external integration. It does not include live environment configuration or the entire internal platform.
Reading does not require an internal knowledge base. Institution rules and actual mappings come from the integration project.

## Maintenance steps

1. Run `node scripts/check-sdk-contracts.mjs scripts/aci-cli/sdk/common-sdk-1.5.5.jar` from the Skill root. It compares the bundled JAR's qualified direct parents/interfaces, declared and inherited fields, enum constants and method signatures with contracts.json, and checks the corresponding Markdown field tables. Inherited fields are read from the actual SDK parent graph, not merely inferred from the documentation. The checker reads the included artifact and never downloads a replacement. It does not validate business semantics or runtime default-method exception bodies.
   After any differences, review actual SDK methods, inherited fields, default methods and enums; update type summaries and field notes together rather than changing only one representation.
2. Check platform entry points and capability registration; distinguish declared contracts from usable flows.
3. After template changes, check SPI wiring, security order, serialization and exception paths.
4. Validate links, JSON, SDK/type-snapshot SHA-256 and selected SPI coverage.
5. Run Agent tasks against synthetic projects and record actual changes, commands and results; structural checks do not replace behavioral validation.
6. Record SDK/template versions and actual artifact checksums in release notes.

See [maintainer validation](../maintainer-validation.md) for source checks, bundled-SDK generated-project regression and host security conformance. A content/CLI check cannot substitute for SDK-backed or institution acceptance checks.

## Public-distribution boundary

The Skill uses [Apache-2.0](../../scripts/aci-cli/THIRD-PARTY-NOTICES.md#component-license). AIS SDK 1.5.5 and its standalone consumer POM are included with the Skill and CLI; a platform-supplied generic scaffold remains an alternative to CLI generation. Institution materials and other platform libraries retain their own rights.
Do not include real keys, production configuration or real card data. Original key material must not enter ordinary delivery packages.

CLI source, templates, the bundled SDK and local checks are included. Whether the CLI and generated adapters have been built and validated depends on the actual environment and evidence.
Documentation and synthetic tests do not establish successful real-institution integration or public-release approval.
