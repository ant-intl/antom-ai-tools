# AIS SDK SPI Contract Index

SDK 1.5.5 exposes **20 business methods across six interfaces** and a separate UnifiedNotificationHandler for shared webhooks. Nineteen business methods have dedicated platform POST entries; each still requires explicit channel capability registration and an implemented SPI bean. Only the offline collection notification remains SDK-only. Transaction entries serve iPay/platform traffic, not public checkout calls. The platform handles ACS and online-bank browser returns directly. See [browser callbacks](../../07-notifications-and-callbacks.md) and [NotifyFacade](../models/NotifyFacade.md).

See the [shared webhook entry and per-event HTTP replies](../../07-notifications-and-callbacks.md).

| Interface | Method / method reference | Java requirement | Platform availability | Operation | Business purpose |
| --- | --- | --- | --- | --- | --- |
| PaymentService | [pay](pay.md) | Optional; throws by default | Endpoint available; registration required | pay | Create a non-card payment order |
| PaymentService | [initPayment](initPayment.md) | Optional; throws by default | Endpoint available; registration required | initPayment | Initialize card 3DS authentication |
| PaymentService | [authorize](authorize.md) | Optional; throws by default | Endpoint available; registration required | authorize | Start card authorization in 2D |
| PaymentService | [authenticateAuthorize](authenticateAuthorize.md) | Optional; throws by default | Endpoint available; registration required | authenticateAuthorize | Authorize a card after successful 3DS |
| PaymentService | [cancel](cancel.md) | Optional; throws by default | Endpoint available; registration required | cancel | Cancel a card or non-card payment |
| PaymentService | [capture](capture.md) | Optional; throws by default | Endpoint available; registration required | capture | Capture a card authorization |
| PaymentService | [inquiryPayment](inquiryPayment.md) | Optional; throws by default | Endpoint available; registration required | inquiryPayment | Query a redirect payment, card authorization, capture or cancellation |
| RefundService | [refund](refund.md) | Required abstract method within this interface | Endpoint available; registration required | refund | Refund a card or non-card payment |
| RefundService | [inquiryRefund](inquiryRefund.md) | Optional; throws by default | Endpoint available; registration required | inquiryRefund | Query a specific refund |
| NotificationService | [notifyPayment](notifyPayment.md) | Required abstract method within this interface | Endpoint available; registration required | — | Accept a final card authorization result |
| NotificationService | [notifyCapture](notifyCapture.md) | Optional; throws by default | Endpoint available; registration required | — | Accept a card capture result |
| NotificationService | [notifyRefund](notifyRefund.md) | Optional; throws by default | Endpoint available; registration required | — | Accept a refund result |
| NotificationService | [notifyCancel](notifyCancel.md) | Optional; throws by default | Endpoint available; registration required | — | Accept a cancellation result |
| NotificationService | [notifyOnlineBankPayment](notifyOnlineBankPayment.md) | Optional; throws by default | Endpoint available; registration required | onlineBankPaymentNotify | Receive a non-card redirect payment result |
| NotificationService | [notifyReceivePayment](notifyReceivePayment.md) | Optional; throws by default | SDK only | — | Receive an offline collection result (reserved) |
| VaultService | [consult](consult.md) | Optional; throws by default | Endpoint available; registration required | consult | Start consent or payment asset binding |
| VaultService | [applyToken](applyToken.md) | Optional; throws by default | Endpoint available; registration required | applyToken | Obtain or refresh an access token |
| VaultService | [revoke](revoke.md) | Optional; throws by default | Endpoint available; registration required | revoke | Revoke an authorization or binding token |
| VaultNotificationService | [notifyVaulting](notifyVaulting.md) | Optional; throws by default | Endpoint available; registration required | — | Accept an authorization or binding result |
| DisputeNotificationService | [notifyDispute](notifyDispute.md) | Optional; throws by default | Endpoint available; registration required | — | Accept a dispute or chargeback event |

Workbench generation creates the selected SPI entry points. Use the institution protocol to implement mapping, validation and security in the generated project. The customization paths on the method pages describe the full CLI template.

Each method reference lists request, response, and inherited fields; see the [Model index](../models/README.md) for nested objects. Do not provide a
bean for an unsupported capability category. Leave unsupported optional methods with their default unsupported behavior; do not return null as a placeholder for completion. Vaulting is not card-only and does not imply a dependency on payment. The typed notification methods accept `VaultingNotifyRequest` or `DisputeNotifyRequest` and return `NotifyResponse` directly; the platform does not forward them to iPay.
`AuthorizeRequest/Response` belong to `authorize`; `AuthenticateAuthorizeRequest/Response` belong to `authenticateAuthorize`. These methods have distinct operation names. Card-only adapters omit `pay` and leave PAY unregistered. A non-card adapter selects `pay` to create an institution order. See [Current limitations](../../11-current-limits.md).

The final column identifies the outbound business operation, not a protocol version. Notification forwarding uses separate platform operations. Outbound requests separately select `ChannelRouteKey.DEFAULT` or `V1` through `V9`; see [routing](../../06-routing-and-http.md).

Each method page lists request and response fields, requirements, and business meanings. See [Payment field definitions](../payment-sources.md) and [Refund field definitions](../refund-sources.md) for the respective business constraints.
The Adapter must enforce required-field and length constraints; Java types and scaffold validate examples alone are insufficient.

## Platform-provided fields

"Provided by the platform; present" applies only at the invocation stage stated in the table. It does not guarantee that all base-class fields are non-null in every scenario.

| Scenario | Field | Population rule |
| --- | --- | --- |
| Connected channel API request | requestHeaders, channelCode, rawBody | Provided by the platform; present. The Adapter must not select channel identity. |
| Outbound transaction during route preparation | domain, path | Selected by the platform for the operation and protocol key before mapping/signing. The Adapter must not override the destination. |
| Connected institution notification input | requestHeaders, channelCode, rawBody | Provided by the platform; present |
| Connected channel API request or institution notification input | runtimeEnv | Provided by the platform; may be absent. Not used for shadow/sandbox routing. |
| Institution notification input | domain, path | Not applicable; no channel destination is populated. |
| Card authorization/online-bank payment/capture/refund/cancellation NotificationService output | requestHeaders, rawBody | Preserved by the Adapter from the notification input. |
| Card authorization/online-bank payment/capture/refund/cancellation NotificationService output | domain | Populated by the platform before forwarding to iPay; may be null when SPI returns. |
| ACS browser return | GET or POST /acsUrlCallback | The platform forwards query parameters. POST also carries JSON or converted form fields in a separate transparentInfo argument. |
| Online-bank browser return | GET /urlCallback | The platform forwards the business query parameters, preserving repeated values. See [OnlineBankUrlCallbackRequest](../models/OnlineBankUrlCallbackRequest.md). |
| SPI without a connected endpoint | Base-class fields | Automatic injection is not guaranteed; do not treat it as an available capability. |

See [ChannelRequestContext](../context.md) for platform identity access and missing-value behavior. The Adapter reads the context only; SPI methods without connected endpoints are not guaranteed to have a context.

A present requestHeaders field means the collection is supplied, not that any particular header exists. rawBody contains the received text; the platform does not automatically complete its business fields.
