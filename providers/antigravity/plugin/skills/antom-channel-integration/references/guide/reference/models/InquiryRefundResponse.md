# InquiryRefundResponse

[Model index](README.md) · [SPI index](../spi/README.md)

`com.alipay.iacqintegrationhub.channel.sdk.spi.refund.response.InquiryRefundResponse`

Inquiry refund response object.

Extends: `BaseResponse` → [BaseResponse](BaseResponse.md).

## Fields (including inherited fields)

| Field | Java type / nested definition | Source | Requirements / format | Business meaning |
| --- | --- | --- | --- | --- |
| `result` | `Result` → [Result](Result.md) | BaseResponse | Not specified by the SDK; confirm the applicable contract | Unified result of the operation. |
| `refundRequestId` | `String` | InquiryRefundResponse | Not specified by the SDK; confirm the applicable contract | Refund request ID. |
| `refundId` | `String` | InquiryRefundResponse | Not specified by the SDK; confirm the applicable contract | Refund ID. |
| `refundStatus` | `String` | InquiryRefundResponse | Not specified by the SDK; confirm the applicable contract | Refund status. |
| `refundAmount` | `Amount` → [Amount](Amount.md) | InquiryRefundResponse | Not specified by the SDK; confirm the applicable contract | Refund amount. |
| `refundTime` | `String` | InquiryRefundResponse | Not specified by the SDK; confirm the applicable contract | Refund time (ISO 8601). |

Java declarations do not establish business requiredness or a default value. Validate the confirmed interface and institution contract.

## Artifact reference

See the [bundled SDK 1.5.5 source and artifact baseline](../../12-evidence-and-maintenance.md).
