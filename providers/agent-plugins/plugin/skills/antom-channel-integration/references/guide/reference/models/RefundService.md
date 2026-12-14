# RefundService

[Model index](README.md) · [SPI index](../spi/README.md)

`com.alipay.iacqintegrationhub.channel.sdk.spi.refund.RefundService`

Channel refund adapter interface. Implementations must provide refund; refund inquiry may be overridden according to integration scope.
Adapters map requests and results. Whether an operation is exposed depends on channel-module registration, not the existence of this interface.
SPIs do not define HTTP addresses: platform Controllers own ingress and routing configuration owns channel egress.

## Fields (including inherited fields)

| Field | Java type / nested definition | Source | Requirements / format | Business meaning |
| --- | --- | --- | --- | --- |

Java declarations do not establish business requiredness or a default value. Validate the confirmed interface and institution contract.

## Declared methods

- `RefundResponse refund(RefundRequest request)` — Request a refund against the original card or non-card payment and identify this refund by its own refund request ID.
- `InquiryRefundResponse inquiryRefund(InquiryRefundRequest request)` — Query the processing result of the refund identified by the refund references.

## Artifact reference

See the [bundled SDK 1.5.5 source and artifact baseline](../../12-evidence-and-maintenance.md).
