# Field Mapping, Business Results and Error Handling

## 1. Where mapping belongs

Start at the [selected SPI](reference/spi/README.md). For an SPI-only project, implement the method using typed mappers, injected platform services and tests. In a full template use the selected `customize/api/*ApiCustomization`, `ChannelApiExtension` or `ChannelNotificationExtension` and reuse `ChannelInvocationTemplate`. Keep institution logic out of controllers, route selection and SDK DTOs.

## 2. Extract rules from the institution contract

Build a working map from the selected method, the institution's protocol version and sanitized fixtures. Use the table below as a checklist while implementing. No separate mapping file or user-entered spreadsheet is required. Cover outbound requests, inbound responses and authenticated notifications independently. Ask only for unresolved rules that affect business behavior or security.

| Standard field path | Institution field path | Direction | Condition/default | Conversion | Validation/error policy | Evidence |
| --- | --- | --- | --- | --- | --- | --- |
| paymentRequestId | To be supplied | Request | Institution protocol | Original value or explicit rule | Whether absence is rejected | Protocol version/section |
| paymentAmount.value | To be supplied | Request | Paired with currency | Minor currency units to institution units | No silent rounding | Protocol and test vectors |
| result.resultStatus | Institution status field | Response | Success/failure/processing | Agreed result-code mapping | Unknown must not become success | Platform result-code configuration |
| paymentId | Institution transaction ID | Response | Actual response | Do not substitute request ID | Contract-specific missing-value handling | Institution example |

Verify paths and types against the bundled JAR. Prefer no-argument construction with setters or a supported builder. Avoid positional constructors from older SDK builds. If two sources conflict, report the exact field and conflicting rules.

## 3. Outbound request implementation order

1. Select the confirmed protocol, validate operation-specific requirements and call `prepareRoute` before mapping. Distinguish null objects, empty strings and absent values. Errors should identify the field without including complete card data.
2. Map only contracted fields into the institution payload. For `order.goods[]` create one target element per source element and populate all of its fields together. Preserve order and distinguish an absent array from an empty one when required.
3. Return dynamic-path business values from `mapUrlParameters`; the platform still owns the domain and path template.
4. Use transport customization for institution-approved headers, Query, Form and HTTP method.
5. Compute security values from the exact content that will be sent. Recompute digests/signatures after changing the body.
6. After platform transport, verify/decrypt according to the protocol before mapping the readable body into a standard response.

The full template calls `mapUrlParameters` only when the prepared path contains placeholders. `mapRequestBody` can return null for bodyless requests. For exact text, use `ChannelOutboundRequest.setRawBody` as described in the [HTTP guide](06-routing-and-http.md).

## 4. Key field rules

| Category | SDK fact | Integration rule |
| --- | --- | --- |
| Amounts | Amount.currency and Amount.value are String; value represents minor currency units | Convert according to currency and protocol using exact decimal arithmetic, not float/double |
| Identifiers | paymentRequestId is distinct from paymentId; refundRequestId from refundId | Request identifiers and transaction identifiers are not interchangeable |
| Time | Most fields are String | Java types do not establish format or timezone; confirm the contract before conversion |
| Boolean/mode | PaymentMethodMetadata.is3DSAuthentication is Boolean; PaymentFactor.isAuthorization is String | Do not infer types from names or conflate authentication and authorization |
| Payment inquiry | `InquiryPaymentRequest.transactionType` is a string. `TransactionType.PAY` identifies non-card payments and is distinct from `PAYMENT` | Use the actual operation and original identifier. Test capture and cancellation queries separately |
| Capture | `CaptureRequest.captureMode` is a string, `MANUAL` or `AUTOMATIC` | Map the agreed mode and this capture’s amount. Keep the original authorization reference separate |
| 3DS challenge | `InitPaymentResponse.normalUrl`, `redirectMethod` and `redirectParams` | Preserve POST fields as a string map. An omitted method defaults to GET. See [browser returns](07-notifications-and-callbacks.md#6-acs-browser-callback) |
| Transparent information | Most declared transparentInfo fields are JSON-object Strings; AuthorizeRequest uses Map<String,String>; PayRequest and InitPaymentRequest have no such field | Use declared capabilities only; putTransparentInfo preserves other members. Upstream owns cross-operation persistence |
| Merchant | Merchant under Order.merchant has no merchantId field | Security requests use ChannelRequestContext.current().getMerchantId(); do not invent business DTO getters |
| Routing fields | Platform populates BaseChannelRequest.domain/path/channelCode | Do not emit them as institution business body fields or overwrite them |
| Request headers | requestHeaders contains inbound information, not a default outbound allowlist | Select headers explicitly per institution protocol; do not forward the entire map |
| Callback URLs | Redirect and notification URLs are business mapping values, not institution API egress routes | Preserve the complete confirmed URL, including query parameters such as isSandbox; do not add sandbox recognition or route selection to the adapter |

See [model references](reference/models/README.md) for nested fields. A table entry saying that code does not declare a requirement does not mean the business may omit it.

## 5. Responses and result codes

`BaseResponse.result` is the platform-standard result. `Result` contains resultStatus, resultCode and resultMessage; S/F/U mean success, failure and unknown.
Transaction lifecycle information also appears in `InquiryRefundResponse.refundStatus`, `Transaction.transactionResult` and similar fields. HTTP 200 alone must not produce Result.success, and acceptance must not be assumed to be a final transaction state.

Determine institution success codes and result mappings in the selected customization. Implement response mapping per API:

- Only confirmed institution success criteria may produce the corresponding standard success combination.
- When platform mapping is needed, select the SDK [ResultCodeApi](reference/models/ResultCodeApi.md) constant directly in that SPI. For `initPayment` call the injected `resultCodes.mapping(channelCode, code, message, ResultCodeApi.INIT_PAYMENT.getCode())`. Where the SDK delegate is already registered, `ResultCodeHelper.mapping(channelCode, code, message, ResultCodeApi.INIT_PAYMENT)` accepts the enum. Assert the exact operation key in tests.
- Handle null, unknown institution codes and platform query failures explicitly; do not fabricate success.
- The platform fallback for a missing mapping is unknown, not an institution success code.

Confirm distinctions between unknown, processing, declined payments and technical exceptions with the platform configuration owner. A payment declined by an institution is a payment-failure result, separate from dispute handling.
`ResultCodeService` also offers multi-level result-code overloads; see the [platform API reference](reference/http.md). Use them only when the institution actually provides hierarchical codes.

## 6. Non-2xx, empty responses and exceptions

Platform HTTP preserves non-2xx responses. The CLI template accepts only 2xx by default; when the confirmed protocol returns business codes in other statuses, override `acceptResponseStatus` in the selected `ChannelApiExtension`. Accepted bodies still pass through response security before mapping; accepting HTTP status does not imply business success. Add non-2xx cases and verify actual result-code mapping rather than guessing another institution's policy.

Do not hide problems by:

- Catching all exceptions and returning success, an empty Result or null.
- Continuing business-field mapping after signature verification fails.
- Discarding the original institution error code and retaining only a generic exception message.
- Placing complete institution bodies in transparentInfo and forwarding sensitive content upstream without confirmation.

`ChannelHttpResult.rawBody` is the original response text; `body` is text after security processing. Use the appropriate version for mapping and the protocol-required original content for verification.

## 7. Same-call transparent information

`InquiryRefundRequest` can carry an upstream JSON object string. `RefundResponse` and `CancelResponse` can return one. Use `putTransparentInfo` for individual approved values. `AuthorizeRequest` uses a string map. Avoid wholesale copies of institution payloads.

The full invocation template already runs both SDK helpers. In SPI-only implementations call `TransparentInfoSupport.capture(request)` before any network side effect and `TransparentInfoSupport.mergeInto(snapshot, response)` after response mapping. Invalid request JSON fails before transport. With a snapshot, explicit response keys win, including null, and malformed response JSON falls back to the snapshot. This is a shallow merge. Upstream owns persistence across operations.

## 8. Verify the generated implementation

Use synthetic fixtures and mocked platform services. Assert the final outbound body, query, path and headers, then compare the returned DTO with expected values. Check missing mandatory fields, exact amount conversion, two different array elements, unknown and pending statuses, malformed or unsigned responses where verification is required, and confirmed non-2xx handling. For transparent data test key collisions, unrelated keys, invalid input before HTTP and calls without a snapshot. Check [notification acknowledgment](07-notifications-and-callbacks.md) separately.
