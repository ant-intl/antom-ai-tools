# [=artifactId]

Channel: [=channelCode]. AIS SDK: [=sdkVersion] (provided). ACI template: [=templateVersion].

## Start development

1. `customize/api/*ApiCustomization.java`: complete the default implementation for each selected SPI. Transaction extensions validate and map fields, including any dynamic path parameters. Notification extensions validate and map authenticated plaintext. The classes in `spi/` register the implementations and delegate to the template.
2. `customize/transport/ChannelTransportCustomization.java`: configure GET/POST, headers, query parameters and similar protocol details. Do not configure domains or connection settings, or create another HTTP client.
3. `customize/security/ChannelSecurityCustomization.java`: implement the selected canonical text and result placement. The two signature/encryption choices create `demo` platform-service examples without choosing an algorithm or declaring a completed protocol. These hooks throw until implemented. Choose platform computation or custom calculation after reviewing the institution protocol; custom calculation obtains material through platform queryKey and uses a mature library. Follow the protocol's actual operation order and stop on security failure.
4. `src/test/resources/scenarios/<method>/<id>.json`: prepare independent protocol cases before implementing the mapper. Adding a confirmed case automatically adds a test invocation. Mock platform boundaries; do not call real institutions or use production secrets.
5. `src/test/java/*DeliveryTest.java`: execute the real SPI, protocol mapping and security/transport hooks. Assert exact HTTP properties, typed security inputs, result-code mapping inputs, final results and failure boundaries. Include applicable success/rejection/processing/input/security/HTTP cases. Do not generate expected results from the code under test or remove assertions to pass unfinished code.
6. `aci package --project .`: resolve dependencies, verify the actual SDK JAR/POM, run all tests and inspect the ordinary JAR. Initial delivery-test failures are expected: unfinished business behavior must not be reported as passing.

You may first run `mvn -Dtest=GeneratedStructureTest test` to check structural wiring; this is not delivery acceptance. Use Java 8 / Maven 3.6.3+.

## Test layers and independent fixtures

- `GeneratedStructureTest`: exactly one bean per selected SPI family and the exact selected SDK method signatures. Private protocol helpers and supported dependencies such as `ResultCodeService` are allowed; the test host supplies a mock result-code service.
- `TemplateRuntimeTest`: bodyless and raw-text requests, exact text passed to HTTP, response-status policy, protocol selection, path dispatch and security failure boundaries. These are framework checks, not institution acceptance.
- `*SecurityContractTest`: synthetic hooks exercise the generated security-step order, merchant/algorithm/content/key-purpose/runtime-parameter delegation, abort on security exceptions or false platform verification, and use of the processed ciphertext in HTTP. These tests do not implement institution protocols or execute real cryptographic algorithms. Fixed test sentinels are not production IVs, signatures or keys.
- `*DeliveryTest`: execute real protocol mapping and security/transport hooks through SPI for every confirmed case. Empty/unconfirmed fixtures, malformed data and unfinished hooks must fail, including in expected-failure cases. Mocked computation results prove delegation, not institution algorithm compatibility. Custom computation requires independent valid/invalid signature or encryption vectors.

Security contract tests use synthetic subclass hooks and do not require the real customization to remain unfinished. Completing the real hooks must leave those wiring tests passing; delivery fixtures and protocol-specific tests establish the implemented behavior. Keep the same HTTP, identity and fail-closed security boundaries when adapting template assumptions for a confirmed protocol.

Each `src/test/resources/scenarios/<method>/` contains one JSON file per case. For example,
`success.json`, `business-rejected.json` and `invalid-signature.json`. The generated `success.json`
is explicitly unconfirmed; complete it from the protocol before setting `confirmed` to true.
That flag records a developer decision, not platform or institution approval.

| Case field | Contents |
| --- | --- |
| `id`, `category`, `confirmed` | Unique lowercase ID matching the filename; category is success, business-failure, processing, validation-failure, security-failure, http-failure, mapping-failure, identity or protocol |
| `input` | AIS-standard request; notifications include synthetic raw messages and headers. Explicit null is allowed for missing-input cases |
| `context` | Independent host identity: present, channelCode, merchantId and runtimeEnv (explicit string/null). Never derive identity from input or raw notification content |
| `http` | Expected calls (0 or 1), plus response with statusCode/headers/body or an exception. Optional routeKey (defaults to DEFAULT) and path identify the expected platform route. Notifications use calls:0 |
| `expectedRequest` | When HTTP is called: final method, pathParameters, headers, queryParameters, formParameters, contentType (SDK enum name or null), attributes and exact body text/null |
| `security` | One object per selected step, containing calls, exact SDK request, result or exception. A skipped step explicitly declares calls:0; use {} when all steps are none |
| `resultCode` | Expected mapping calls with exact arguments and SDK Result/exception; [] forbids any result-code service call |
| `expectedResult` or `expectedException` | Exactly one expected outcome. Exceptions require exact type/message; unfinished UnsupportedOperationException is never a valid business outcome |

The `expectedRequest` structure is shown below. Values must come from the confirmed protocol,
and map fields must be explicit. {} and null differ. Body is exact text, not a JSON object;
null means an absent body. For byte-sensitive messages, use bodyFile naming a sibling .txt
instead of body. Set `http.path` to the prepared fixed or dynamic path for the test. Dynamic-path assertions
check the raw placeholder values supplied to the platform. Live routing and final network
encoding remain platform responsibilities.

```json
{
  "method": "<confirmed method>",
  "pathParameters": {},
  "headers": {},
  "queryParameters": {},
  "formParameters": {},
  "contentType": "<SDK ContentType enum name>",
  "attributes": {},
  "body": "<exact text supplied to platform HTTP>"
}
```

Security boundary requests use SDK field names, including merchantId, algorithm, content,
signature and applicable parameters. Verification results may be true or false; other boundaries
may return results or throw configured exceptions. Key-query results contain test material only.
Calls on unselected steps or extra HTTP/security/mapping calls fail the test. Multi-call protocols,
custom exceptions and specialized assertions can use ordinary JUnit tests instead of expanding
the fixture format into a workflow language.

## Actual security compatibility

For platform computation, local mocks validate input assembly and output placement only.
Run the platform-host conformance test with the actual adapter JAR, real platform security
service and synthetic key lookup to validate deployed-library compatibility. No platform
implementation source needs to be copied into this project.

For adapter computation, mock queryKey only and execute the real adapter algorithm using
independent synthetic vectors. Verify deterministic signatures against known expected values;
verify randomized signatures/ciphertexts with the correct peer public/private key instead of
requiring identical outputs. Platform signing uses the platform private key, while verification
uses the institution public key; encryption uses the institution public key and decryption uses
the platform private key. Do not assume sign/verify or encrypt/decrypt select the same key pair.

## Platform request context

All generated sign, verify, encrypt, decrypt and queryKey requests obtain `merchantId`
from `ChannelRequestContext.current().getMerchantId()`. The wrapper resolves it before
calling protocol hooks and overwrites any hook-supplied merchant. Implement payload,
signature, runtime cipher options and result placement only; do not implement merchant
selection or copy business fields into trusted identity.

Production adapter code may read `current()`, `getChannelCode()`, `getMerchantId()` and
`getRuntimeEnv()`. Only the platform host binds the context and clears it in `finally`.
Missing context or merchant fails closed; `runtimeEnv` may be null and must not default
to a test environment. Identity is synchronous and is not inherited by asynchronous work.

Delivery tests simulate this host lifecycle with each case's independent context values.
Security contract tests cover missing identity, hook identity overrides and same-thread
cleanup. Structure tests compile the SDK's `BaseChannelRequest.runtimeEnv` accessors/builder
and `PaymentNotifyRequest.transparentInfo` accessors/builder; use the notification builder,
not a field-count-dependent all-arguments constructor. Use `transparentInfo` for confirmed passthrough context; the field does not carry trusted identity.

| SPI | Security step | SDK request and result |
| --- | --- | --- |
<#list capabilities as cap><#list cap.directions as direction><#list security[cap.method][direction] as step><#if step.implementation != "none">
<#assign id=direction+step.operation?cap_first>
<#if step.implementation == "adapter">
| [=cap.method] | `[=id]` | request: SecurityKeyRequest; result: synthetic SecurityKeyMaterial |
<#else>
| [=cap.method] | `[=id]` | request: Security[=step.operation?cap_first]Request; result: <#if step.operation == "verify">boolean<#else>string</#if> |
</#if>
</#if></#list></#list></#list>

## Selected capabilities

<#list capabilities as cap>
<#assign service=cap.serviceClass>
- `[=cap.method]`: `spi/[=service].java` → `customize/api/[=cap.method?cap_first]ApiCustomization.java`.
</#list>

Select `pay` to create a non-card payment order and return the next payment action.
Card-only adapters select the operations their protocol supports. `authorize` starts
card authorization from 2D and may request a 3DS step-up. In a staged 3DS flow,
`initPayment` starts identity verification and `authenticateAuthorize` submits the
authorization after verification succeeds. Each SPI uses its own route operation.
`inquiryPayment` covers redirect payment, card authorization, capture and cancellation.
`notifyPayment` receives the final card authorization result. `notifyOnlineBankPayment` handles the result of a non-card redirect payment. For a shared webhook, return `NotifyType.ONLINE_BANK_PAYMENT_RESULT` after verifying the event. Override `buildOnlineBankPaymentAck` when the institution needs a custom HTTP response.
<#if qualifyPaymentNotifications>
Both notification methods use PaymentNotifyRequest. Keep the matching Spring `@Qualifier("notifyPayment")` or `@Qualifier("notifyOnlineBankPayment")` on each additional protocol implementation to wire the methods independently.
</#if>
`refund`, `inquiryRefund` and `notifyRefund` represent refund submission, inquiry
and asynchronous notification respectively.

Vault methods and dispute notifications are independent selections. Their SDK 1.5.5 interfaces use
default unsupported methods, so selecting a notification does not add transactions or
require `notifyPayment`. `VaultNotificationService` and `DisputeNotificationService`
receive their typed request and return `NotifyResponse`; they are separate from the
older raw-input `NotificationService`. Each extension receives the original request
with its SDK type and authenticated plaintext.

## Add a protocol version

Add a Spring component with the same extension types as the existing selected SPI implementation.
Reuse its default customization where helpful. Override `getRouteKey()` with a distinct key from
`V1` through `V9`, and implement a read-only `matches(request)` for the confirmed protocol marker.
Spring injects the typed list into the SPI. Registration rejects duplicate keys. At invocation, one
named match wins. If none match, the template tries DEFAULT’s own match. Multiple named matches
or no eligible implementation fail the call. Narrow DEFAULT’s match when the protocol must reject
unknown version markers. Failures after selection stop the chosen invocation.

Override `security(ChannelMessageSecurity defaults)` to use another security component for a
transaction or notification. Override `transport(ChannelTransport defaults)` for a transaction’s
HTTP settings. Inject these components into your protocol implementation and return the chosen
one from the override. Outbound and inbound messages expose the selected key through `getRouteKey()`.

Configure each outbound route with the platform. The template prepares the selected route
before mapping or signing. Notification versions select local security and mapping and do
not prepare an outbound route.

Generated operation names identify local adapter hooks, not platform route registrations.
SDK declarations do not establish host entry availability; confirm the selected entries
before running real UAT. Default mappings throw until the protocol is implemented.

The template snapshots declared request `transparentInfo` before mapping and shallow-merges
it after response mapping through `TransparentInfoSupport`. Response keys, including null,
take precedence; unknown request members survive. Requests without this declared capability,
such as `PayRequest` and `InitPaymentRequest`, are not given new fields. Notifications cannot
recover context from a previous payment request automatically.

After route preparation, paths without placeholders use fixed HTTP and skip mapUrlParameters.
Paths with placeholders use dynamic HTTP and raw parameter values from the selected extension.
Read the prepared platform route when signatures depend on the actual target.
For no body, return null from mapRequestBody or use setRawBody(null). For exact protocol text or
raw ciphertext, use ChannelOutboundRequest.setRawBody. Use getSerializedBody for header signing
and digests, keeping the final payload unchanged afterward unless the protocol says otherwise.
Override the selected extension’s acceptResponseStatus only when the institution defines
business responses outside 2xx. Accepted error bodies still undergo security processing before
mapping; status acceptance never means business success.

`aci package` records each declared case ID/category, its fixture hash and matching Surefire
execution. The report separates local verification from platform conformance, which the CLI
does not run. Every selected SPI must have at least one confirmed success, processing or
protocol case that returns an expected result; exception-only cases cannot establish that
mapping is implemented. Review applicable missing scenarios before delivery; no fixed test
count proves protocol completeness.

The platform owns channel-context assembly and capability registration, domain/sandbox routing, key lookup and notification forwarding. The generated manifest does not automatically modify platform configuration.

## Security steps

`demo` marks an unfinished platform-call example, not a production security policy. Its displayed order is only skeleton wiring; confirm the actual algorithm, content, parameters, encoding and order before implementation. Advanced `platform`/`adapter` configurations represent explicitly supplied rules rather than wizard defaults.

| SPI | Direction | Order | Operation | Implementation | Algorithm / key-query type | Rule reference |
| --- | --- | --- | --- | --- | --- | --- |
<#list capabilities as cap><#list cap.directions as direction><#list security[cap.method][direction] as step>
| [=cap.method] | [=direction] | [=step?index + 1] | [=step.operation] | [=step.implementation] | [=(step.algorithm)!((step.keyAlgorithm)!"-")] | [=step.rule] |
</#list></#list></#list>

Generation configuration must not contain real keys. The CLI distribution includes SDK 1.5.5 and its consumer POM; generation copies them into this project's local Maven repository. Keep the SDK dependency provided so the adapter JAR relies on the platform host runtime.
