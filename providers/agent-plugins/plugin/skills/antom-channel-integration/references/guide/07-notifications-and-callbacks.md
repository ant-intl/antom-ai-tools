# Notifications and Browser Callbacks

## Dedicated and shared webhooks

Each dedicated entry uses `POST /{channelCode}/channel/{method}/{merchantId}`. Use `POST /{channelCode}/channel/commonNotify/{merchantId}` when an institution sends transaction and dispute events to one URL. Register one channel-local `UnifiedNotificationHandler` plus the channel capabilities for the supported events. Give both entries the same business mapping and acknowledgment contract.

| Institution event (example) | Verified NotifyType | Dedicated method | Business SPI result | Optional HTTP reply hook |
| --- | --- | --- | --- | --- |
| payment.result (card authorization result) | PAYMENT_RESULT | notifyPayment | PaymentNotifyRequest | buildPaymentAck |
| onlinebank.payment.result | ONLINE_BANK_PAYMENT_RESULT | notifyOnlineBankPayment | PaymentNotifyRequest | buildOnlineBankPaymentAck |
| capture.result | CAPTURE_RESULT | notifyCapture | CaptureNotifyRequest | buildCaptureAck |
| refund.result | REFUND_RESULT | notifyRefund | RefundNotifyRequest | buildRefundAck |
| cancel.result | CANCEL_RESULT | notifyCancel | CancelNotifyRequest | buildCancelAck |
| dispute.opened or dispute.decided | DISPUTE_RESULT | notifyDispute | NotifyResponse | buildDisputeAck |

The dedicated dispute endpoint and `commonNotify` both invoke `DisputeNotificationService.notifyDispute(DisputeNotifyRequest)` and its optional `buildDisputeAck`. Dispute occurrence and decision share `DISPUTE_RESULT`; the business SPI handles their different statuses. Vaulting uses the dedicated `notifyVaulting` endpoint and optional `buildVaultingAck`. Use the dedicated `notifyOnlineBankPayment` entry or the shared webhook for non-card redirect payment results. Offline receive payment has no public notification entry.

## Verify, identify and map the event

1. On `commonNotify` implement `verify(request)` against the original body and protocol headers. The default `verifyAndDecrypt` calls it and returns the original text. For encrypted webhooks override `verifyAndDecrypt` and return authenticated plaintext. Throw on failure.
2. Read `request.getVerifiedBody()` in `identifyNotifyType`. This method receives a fresh copy. Return the event type without passing state through mutable fields. Register `IDENTIFY_NOTIFY_TYPE` and each selected business capability. Unknown or unregistered events stop before iPay delivery.
3. Reuse the shared handler's verified body in the selected SPI. Dedicated endpoints must perform their own verification and any decryption. Preserve `rawBody` for signature checks. The platform reads `commonNotify`, `notifyOnlineBankPayment` and `notifyCancel` directly as text, so form order, repeated names and escape sequences can matter. Never reconstruct signing input from parsed fields unless the protocol requires it.
4. Map the authenticated event into the declared SPI return type. For shared disputes the platform parses the verified JSON into `DisputeNotifyRequest`. For the five trading methods return a standard notification request and let the platform forward it once. Vaulting and dispute SPIs return their own `NotifyResponse`.

The path merchant replaces the inbound `merchantaccount` header. Use `ChannelRequestContext.current().getMerchantId()` for key lookup. The SPI receives text and single-valued headers. Confirm host support before promising byte-exact signatures, a raw request target or repeated headers.

In the full template, `notifyPayment` and `notifyOnlineBankPayment` have identical Java types. Keep their Spring qualifier groups separate, each with its own DEFAULT mapping.

## Acknowledgment, retries and idempotency

For trading notifications iPay must return a string `responseText`. For vaulting and disputes use the local receipt. The platform passes the original request and the exact receipt string, even empty or whitespace, to the corresponding `build...Ack` method. A missing receipt skips this hook. A null hook result keeps the platform JSON.

Return `NotificationAck` for a custom reply. Set `statusCode` (200–599), `contentType`, optional headers and `body`. The default body type is UTF-8 plain text. Empty bodies and statuses 204, 205 and 304 suppress the body. Use the dedicated media type field and leave transport framing to the platform. Invalid acknowledgments and hook exceptions can yield HTTP 500.

Test one authenticated fixture per event through each enabled entry. Assert the mapped IDs, amount, status, forwarding count and exact receipt. Include tampering, unknown events, duplicate delivery, missing or empty receipts, and forwarding failure. Confirm the institution's redelivery policy before choosing an ACK.

<a id="callback-sandbox-contract"></a>

### Callback sandbox contract

Preserve the entire supplied or registered URL, including `?isSandbox=true` or `&isSandbox=true`. For every dedicated notification, `commonNotify`, `acsUrlCallback` and `urlCallback` the platform uses only the first URL query value. Missing, empty or false means ordinary traffic. An invalid Boolean yields HTTP 400. Body fields and headers cannot override the query.

The platform forwards sandbox traffic to the configured iPay domain with `loadmode=2` and `markuid=0A`. It consumes the URL sandbox flag locally. It does not append the flag to callback URLs automatically. Never infer sandbox state from `runtimeEnv` or add adapter routing logic for it.

## 6. ACS browser callback

The platform owns both browser returns under `/{channelCode}/channel/`. They require no adapter SPI. The outward `InitPaymentResponse.redirectMethod` describes navigation to `normalUrl` and is independent of the return method.

| Return | Query forwarded to iPay | Body forwarded to iPay |
| --- | --- | --- |
| GET `acsUrlCallback` | First `inSerialNo`, `signData` and `outOrderNo` | None |
| POST `acsUrlCallback`, `application/json` | Same three URL parameters | Original body text as a string in `transparentInfo` |
| POST `acsUrlCallback`, `application/x-www-form-urlencoded` | Same three URL parameters | Decoded form fields serialized to JSON text in `transparentInfo`. Single values are strings and repeated values are arrays |
| GET `urlCallback` for online banking | All values, including repeated parameters, except `isSandbox` | None |

For a form POST with `?inSerialNo=A` and body `inSerialNo=B&item=x&item=y`, assert that the query keeps `A` and the decoded `transparentInfo` contains `{"inSerialNo":"B","item":["x","y"]}`. Assert HTTP 400 for empty forms and malformed query encoding on form POSTs in host tests. Keep browser callback body text separate from the adapter's cross-operation transparent information.

The platform returns HTTP 302 with iPay's `iopengwSystemInnerRedirectionUrl` as `Location`. A missing or invalid target yields HTTP 502. The URL must be absolute HTTP(S), include a host and exclude user information. The browser follows this redirect. For an asynchronous non-card payment result use `notifyOnlineBankPayment`, independently of the return URL.

Evidence includes `ChannelController`, `AcsCallbackQuery`, `ShadowTagInboundFilter`, `NotifyFacadeSupport`, `IopengwClient` and the SDK acknowledgment interfaces.
