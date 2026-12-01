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

1. On the shared endpoint, implement `verify(request)` for plaintext. Verify the original body and institution protocol headers. The default `verifyAndDecrypt` calls this method and returns that body. For encrypted webhooks, override `verifyAndDecrypt(request)`, verify the original message and return authenticated plaintext. Throw on failure.
2. In `identifyNotifyType(request)`, read `request.getVerifiedBody()` and return the matching `NotifyType` from the table above. The platform requires `IDENTIFY_NOTIFY_TYPE` and the corresponding business capability. An unknown event, failed verification or unregistered business capability stops processing before iPay.
3. The selected notification SPI selects its local protocol implementation, validates and maps the authenticated data. Reuse the shared handler's verified plaintext. A dedicated entry runs the business protocol's own header/body verification. The notification input preserves `rawBody`, protocol headers and the path merchant in `merchantaccount`; for key lookup use `ChannelRequestContext.current().getMerchantId()`. The SDK supplies the body and single-valued headers for verification. A protocol requiring exact raw bytes, a raw request target or repeated headers needs a separately verified platform capability.
4. For dispute, return the local `NotifyResponse` through the dispute SPI. For card authorization, online-bank payment, capture, refund and cancellation, return the standard request to the platform for a single iPay delivery. The iPay base URL comes from the platform DRM; online-bank results use `/api/open/ais/{aisGroup}/{channelId}/onlinebank/notifyPayment.htm`. Card notifications retain their existing `/card/{method}.htm` routes. Domain registration for outgoing institution services is independent of webhook event dispatch.

When both `notifyPayment` and `notifyOnlineBankPayment` are generated in the full template, they have the same request and response types. Keep each protocol implementation in its SPI’s Spring qualifier group (`notifyPayment` or `notifyOnlineBankPayment`) when adding a version. Each group has its own DEFAULT mapping.

For example, an authenticated refund event on `commonNotify` selects `notifyRefund`, then `buildRefundAck`. It can share a signing protocol with payment while mapping different fields and returning a different receipt. The workbench specification should identify the distinguishing event field, its authenticated value, the selected SPI and its acknowledgment requirements.

## Acknowledgment, retries and idempotency

A successful iPay response contains a string `responseText` in its JSON body. The platform gives the original request and that exact string, including an empty string or whitespace, to the business SPI's acknowledgment method. Override only the methods the institution needs. Return `NotificationAck` with `statusCode`, `contentType`, `headers` and `body`. Returning null keeps the standard platform JSON. A custom acknowledgment with null body produces an empty HTTP body.

For example, `buildPaymentAck` may wrap the receipt in JSON while `buildRefundAck` returns it as plain text. A response-building exception produces HTTP 500. Verification failure, failed iPay transport or an invalid iPay receipt skips custom acknowledgment construction. Test dedicated and shared entries, duplicate events, empty receipts, unexpected events and failure behavior using the agreed redelivery policy.

<a id="callback-sandbox-contract"></a>

### Callback sandbox contract

Sandbox callbacks use the same entry-point paths with `isSandbox=true` in the URL:

```text
/{channelCode}/channel/notifyPayment/{merchantId}?isSandbox=true
/{channelCode}/channel/notifyCapture/{merchantId}?isSandbox=true
/{channelCode}/channel/notifyRefund/{merchantId}?isSandbox=true
/{channelCode}/channel/notifyCancel/{merchantId}?isSandbox=true
/{channelCode}/channel/commonNotify/{merchantId}?isSandbox=true
/{channelCode}/channel/notifyVaulting/{merchantId}?isSandbox=true
/{channelCode}/channel/notifyDispute/{merchantId}?isSandbox=true
/{channelCode}/channel/acsUrlCallback?isSandbox=true
```

Use `&isSandbox=true` when the confirmed URL already has query parameters. A missing, empty or false value means ordinary traffic; an invalid Boolean is rejected with HTTP 400. On these notification paths and the ACS callback, the query decision takes precedence over inbound `loadMode` and `markuid` headers. Other business entry points still use `loadMode=2`. Sandbox recognition is not restricted to prod.

The platform sets its request context, log marker and Tracer attributes before business execution. It removes conflicting inbound sandbox headers and rebuilds `loadmode=2` plus `markuid=0A` when forwarding a sandbox callback to iPay. The iPay domain remains the configured base address. ACS forwards only its business query parameters to iPay; `isSandbox` is consumed by the platform and represented by these headers downstream.

**Adapter responsibility is URL preservation, not sandbox recognition.** Map the complete callback URL supplied under the confirmed integration contract into the institution field, including existing query parameters. If it is registered in the institution console instead, verify that the registered sandbox URL contains the parameter. The platform does not currently generate these public callback URLs or append the parameter automatically. Do not add an `isSandbox` DTO field, callback SPI, scaffold question or sandbox branch to the adapter. Do not infer sandbox from `runtimeEnv`.


## 6. ACS browser callback

The platform directly forwards `GET /{channelCode}/channel/acsUrlCallback` to iPay, reads `iopengwSystemInnerRedirectionUrl` and returns 302 Location. The optional `isSandbox` query parameter follows the [callback contract](#callback-sandbox-contract); it does not create adapter logic or change the three business parameters forwarded to iPay.
This entry point is platform-owned and does not invoke an adapter SPI. The SDK no longer declares a callback SPI; `AcsUrlCallbackRequest` and `AcsUrlCallbackResponse` belong to `sdk.api.gateway.request/response`. The CLI does not generate callback implementations or operation constants.

Location must be a valid absolute HTTP/HTTPS URL with a host and without userinfo; missing/invalid values produce 502. This is a browser redirect, not a server-side fetch by the platform.
`onlineBankUrlCallback` has been removed from the SDK and has no connected platform entry point. Do not generate an implementation or reuse the ACS URL for it.
For encoded parameters such as signData, verify encoding counts with end-to-end examples; logged string representations do not establish identical original values.

Evidence: ChannelController, NotifyFacadeSupport, IopengwClient, IpayGatewayRoutes, IpayChannelIdentity, NotificationService and CLI notification-extension templates.
