# InquiryPaymentResponse

[Model index](README.md) · [SPI index](../spi/README.md)

`com.alipay.iacqintegrationhub.channel.sdk.spi.payment.response.InquiryPaymentResponse`

Query result for the specified redirect payment, card authorization, capture or cancellation.

Extends: `BaseResponse` → [BaseResponse](BaseResponse.md).

Implements: `com.alipay.iacqintegrationhub.channel.sdk.spi.base.TransparentInfoResponse`.

## Fields (including inherited fields)

| Field | Java type / nested definition | Source | Requirements / format | Business meaning |
| --- | --- | --- | --- | --- |
| `result` | `Result` → [Result](Result.md) | BaseResponse | Not specified by the SDK; confirm the applicable contract | Unified result of the operation. |
| `paymentAmount` | `Amount` → [Amount](Amount.md) | InquiryPaymentResponse | Not specified by the SDK; confirm the applicable contract | Payment amount. |
| `normalUrl` | `String` | InquiryPaymentResponse | Not specified by the SDK; confirm the applicable contract | Normal URL. |
| `orderCodeForm` | `OrderCodeForm` → [OrderCodeForm](OrderCodeForm.md) | InquiryPaymentResponse | Not specified by the SDK; confirm the applicable contract | Order code form. |
| `paymentResultInfo` | `PaymentResultInfo` → [PaymentResultInfo](PaymentResultInfo.md) | InquiryPaymentResponse | Not specified by the SDK; confirm the applicable contract | Payment result info. |
| `transactions` | `List<Transaction>` → [Transaction](Transaction.md) | InquiryPaymentResponse | Not specified by the SDK; confirm the applicable contract | List of subsequent transactions (captures, cancels). |
| `transparentInfo` | `String` | InquiryPaymentResponse | Not specified by the SDK; confirm the applicable contract | Channel information reusable across related business operations. Upstream owns persistence, correlation and merging across operations. |

Java declarations do not establish business requiredness or a default value. Validate the confirmed interface and institution contract.

## Declared methods

- `void putTransparentInfo(String key, Object value)` — Add or replace one literal key while preserving other JSON-object members. Empty content is treated as an empty object; parsing or serialization failure preserves the original field and throws. The value may be null, an object or an array.

## Artifact reference

See the [bundled SDK 1.5.5 source and artifact baseline](../../12-evidence-and-maintenance.md).
