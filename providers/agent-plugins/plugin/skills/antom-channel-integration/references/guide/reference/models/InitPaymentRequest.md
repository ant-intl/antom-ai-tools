# InitPaymentRequest

[Model index](README.md) · [SPI index](../spi/README.md)

`com.alipay.iacqintegrationhub.channel.sdk.spi.payment.request.InitPaymentRequest`

Request to start cardholder 3DS authentication.

Extends: `BaseChannelRequest` → [BaseChannelRequest](BaseChannelRequest.md).

## Fields (including inherited fields)

| Field | Java type / nested definition | Source | Requirements / format | Business meaning |
| --- | --- | --- | --- | --- |
| `requestHeaders` | `Map<String, String>` | BaseChannelRequest | Not specified by the SDK; confirm the applicable contract | Inbound request headers supplied to the SPI. |
| `channelCode` | `String` | BaseChannelRequest | Not specified by the SDK; confirm the applicable contract | Canonical channel code supplied by the platform module. |
| `runtimeEnv` | `String` | BaseChannelRequest | Not specified by the SDK; confirm the applicable contract | Runtime environment information: test, dev, pre, gray, prod. |
| `rawBody` | `String` | BaseChannelRequest | Not specified by the SDK; confirm the applicable contract | Original request body text. |
| `domain` | `String` | BaseChannelRequest | Not specified by the SDK; confirm the applicable contract | Platform-selected channel base address for protocol/signature use only; the platform still validates the final HTTP destination. |
| `path` | `String` | BaseChannelRequest | Not specified by the SDK; confirm the applicable contract | Channel path for the current operation, potentially containing placeholders; the platform dynamic HTTP entry point handles path parameters. |
| `paymentRequestId` | `String` | InitPaymentRequest | Not specified by the SDK; confirm the applicable contract | Unique payment request identifier used for idempotency of the current operation. |
| `paymentAmount` | `Amount` → [Amount](Amount.md) | InitPaymentRequest | Not specified by the SDK; confirm the applicable contract | Amount for this payment, using the currency and minor-unit conventions of Amount. |
| `order` | `Order` → [Order](Order.md) | InitPaymentRequest | Not specified by the SDK; confirm the applicable contract | Order associated with this payment. |
| `paymentMethod` | `PaymentMethod` → [PaymentMethod](PaymentMethod.md) | InitPaymentRequest | Not specified by the SDK; confirm the applicable contract | Payment method and metadata used for this payment. |
| `paymentFactor` | `PaymentFactor` → [PaymentFactor](PaymentFactor.md) | InitPaymentRequest | Not specified by the SDK; confirm the applicable contract | Factors affecting the payment flow, including capture mode, recurring payment and installment plan. |
| `paymentExpiryTime` | `String` | InitPaymentRequest | Not specified by the SDK; confirm the applicable contract | Payment expiry time in ISO 8601 format. |
| `paymentRedirectUrl` | `String` | InitPaymentRequest | Not specified by the SDK; confirm the applicable contract | URL to which the user is redirected after payment. |
| `paymentNotifyUrl` | `String` | InitPaymentRequest | Not specified by the SDK; confirm the applicable contract | URL receiving asynchronous payment-result notifications. |
| `env` | `Env` → [Env](Env.md) | InitPaymentRequest | Not specified by the SDK; confirm the applicable contract | Client device, network and browser environment for the current request. |

Java declarations do not establish business requiredness or a default value. Validate the confirmed interface and institution contract.

## Artifact reference

See the [bundled SDK 1.5.5 source and artifact baseline](../../12-evidence-and-maintenance.md).
