# From Generated Project to Callable Adapter

## 1. Prepare before starting

Confirm SDK/template versions, channel code, card or non-card integration, 3DS interaction mode, transaction/notification scope, institution protocol, field mappings, result-code rules, synthetic examples and the platform configuration owner.
Institution examples are not standard SDK protocols. Do not copy another channel's fields, success codes, headers or signatures.

For new-project creation, follow the authoritative [generation intake](../project-generation.md#confirm-the-generation-inputs): obtain a valid user-supplied institution code in a standalone question and wait for its answer before asking about other missing inputs or creating files. Detailed mappings, algorithms, order, computation mode and fixtures are implementation inputs, not prerequisites for merely creating a skeleton.

The default workflow uses ACI template 0.2.0; see [project generation](../project-generation.md). The CLI includes the AIS SDK 1.5.5 JAR and standalone consumer POM in sdk/. Prerequisites: Java 8 and Maven 3.6.3+.
For a generic scaffold supplied directly by the platform, read [scaffold differences](../baseline-scaffold.md) first; do not assume identical class structures.

## 2. Select capabilities by business scope, not class names

| Integration choice | CLI and SDK constraints | Implementation |
| --- | --- | --- |
| Card, 2D authorization | Select `authorize` | Return the authorization outcome or the challenge details when the institution requests 3DS |
| Card, 3DS authentication | Select `initPayment` | Request the challenge URL and parameters needed for cardholder authentication |
| Card, authorization after completed 3DS | Select `authenticateAuthorize` | Submit the financial authorization with the authentication result |
| Non-card order creation | Select `pay` and `threeDS=none` | Return the order and continuation information. Query the resulting payment with `inquiryPayment` |
| Refunds | Implement refund when selecting RefundService | Select inquiryRefund as needed |
| Notifications | Select any supported trading notifications | A notification-only scope can select refund or cancellation alone. An unselected abstract notifyPayment uses an unsupported bridge |
| Institution-side asset binding (APM) | Select consult, applyToken, revoke and/or notifyVaulting | Optional methods for wallet or other non-card assets through APM. Card binding uses `authorize` |
| Dispute notifications | Select notifyDispute for the supported events | Register the capability and confirm String event-status mappings |
| Offline collection notifications and URL callbacks | SDK declaration does not imply a connected entry point | CLI does not generate capabilities whose entry points are not connected |

All PaymentService methods can be selected independently. A card-only adapter inherits the SDK default for `pay`. RefundService requires `refund` when the service is implemented. NotificationService requires `notifyPayment`; for a refund-only or cancellation-only notification adapter, the generator satisfies this requirement with an unsupported method and registers only the selected events. Vaulting and dispute notifications can be selected independently.
Do not override unselected optional methods; preserve the SDK's default UnsupportedOperationException instead of returning null or fabricated success.
Capability changes must update configuration, implementation, tests and platform registration together. Do not rerun init over an existing project.

## 3. Workbench skeleton and full template

The workbench creates the SPI-only form: the chosen SPI classes, a module-local handler skeleton when a shared webhook is selected, the build, and saved implementation inputs. In the generated directory use the prefilled implementation instruction to implement the institution rules and tests. The table below describes the full CLI protocol template that an agent can reference when implementing that skeleton.

| Location | Generated content | Integrator work |
| --- | --- | --- |
| spi/Channel*Service | Registers typed implementation lists and delegates selected methods to the invocation template | Verify the selected SDK methods against the capability inventory |
| customize/api/*ApiCustomization | Default transaction or notification extension point for each selected method | The agent implements the saved mappings, validation, path parameters and results. Add named protocol implementations when needed |
| customize/security/ChannelSecurityCustomization | Enabled signature/encryption features demonstrate typed platform calls; disabled features perform no computation | Complete fail-closed protocol hooks, choose computation mode, and confirm order, signing input, encoding, parameters and result placement |
| customize/transport/ChannelTransportCustomization | JSON/POST starting point | Set institution method, headers, Query/Form and Content-Type |
| src/test/java | GeneratedStructureTest; SecurityContractTest and DeliveryTest for each method | Distinguish synthetic template validation from real SPI acceptance; add institution scenarios |
| `src/test/resources/scenarios/<method>/<case-id>.json` | Independently confirmed input/context, HTTP/security/result-code expectations, and expected output or failure | Add cases without editing the test runner; generated `confirmed:false` placeholders intentionally fail |
| adapter-spec.json / generation-lock.json | Selections, SDK/template versions and SDK JAR/POM SHA-256 | Preserve provenance; do not edit lock values to bypass validation |

Transaction SPIs select one implementation, prepare the platform route before mapping and signing, and use fixed or dynamic HTTP according to the prepared path. Only dynamic paths invoke `mapUrlParameters`, which supplies raw placeholder values for platform encoding. See [protocol routing](06-routing-and-http.md#2-select-an-explicit-protocol-route-before-mapping).
Notification SPIs use executeNotification. Payment/capture/refund/cancellation notification methods return a standard request for platform forwarding; typed vaulting/dispute notifications return NotifyResponse directly. The adapter does not make iPay calls. See the [implementation workflow](../implementation-workflow.md).

## 4. From local verification to platform integration

1. Complete the selected protocol implementations and security hooks; replace initially empty fixtures.
2. Run `mvn -Dtest=GeneratedStructureTest test` to check Spring wiring; this does not prove business completeness.
3. Run `mvn clean verify` for real SPI tests, including security failures, unknown business results and exceptions.
4. For a trusted project, run `aci package --project . --json` and inspect reports, dependencies and the plain JAR.
5. Ask the platform to configure bean scanning, uniqueId, capability registration, routes, iPay identity, keys and result codes.
6. Record host validation and institution integration separately. Local success does not mean routes, keys, notifications or ACK behavior are live.
