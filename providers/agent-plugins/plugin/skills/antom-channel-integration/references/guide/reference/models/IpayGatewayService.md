# IpayGatewayService

[Model index](README.md) · [SPI index](../spi/README.md)

`com.alipay.iacqintegrationhub.channel.sdk.api.gateway.IpayGatewayService`

Forward notifications to iPay for acknowledgment or obtain the redirect address for an ACS or online-bank browser return.

## Fields (including inherited fields)

| Field | Java type / nested definition | Source | Requirements / format | Business meaning |
| --- | --- | --- | --- | --- |

Java declarations do not establish business requiredness or a default value. Validate the confirmed interface and institution contract.

## Declared methods

- `NotifyResponse invokePaymentNotify(IpayChannelIdentity identity, PaymentNotifyRequest request)` - Forward the adapter-mapped payment notification to iPay and return the gateway acknowledgment; this does not execute payment again.
- `NotifyResponse invokeOnlineBankPaymentNotify(IpayChannelIdentity identity, PaymentNotifyRequest request)` - Forward the mapped non-card redirect payment result to the online-bank gateway endpoint and return its acknowledgment.
- `NotifyResponse invokeCaptureNotify(IpayChannelIdentity identity, CaptureNotifyRequest request)` - Select the capture-notification path using module identity and forward the standard notification. Actual platform configuration overrides the request domain.
- `NotifyResponse invokeRefundNotify(IpayChannelIdentity identity, RefundNotifyRequest request)` - Forward a standard refund notification. Refund business status is separate from the success of this gateway forwarding call.
- `NotifyResponse invokeCancelNotify(IpayChannelIdentity identity, CancelNotifyRequest request)` - Forward a cancellation result to iPay.
- `AcsUrlCallbackResponse invokeAcsCallBackUrl(IpayChannelIdentity identity, AcsUrlCallbackRequest request)` - Query iPay for the ACS callback result. This interface returns data and does not send an HTTP redirect to the browser directly.
- `AcsUrlCallbackResponse invokeAcsCallBackUrlPost(IpayChannelIdentity identity, AcsUrlCallbackRequest request, String transparentInfo)` - POST the channel JSON as a transparentInfo string in the iPay request body.
- `AcsUrlCallbackResponse invokeOnlineBankUrlCallback(IpayChannelIdentity identity, OnlineBankUrlCallbackRequest request)` - Send the online-bank business query parameters to iPay using GET and return the redirect information.

## Artifact reference

See the [bundled SDK 1.5.5 source and artifact baseline](../../12-evidence-and-maintenance.md).
