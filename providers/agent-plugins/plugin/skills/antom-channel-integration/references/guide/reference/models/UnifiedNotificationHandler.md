# UnifiedNotificationHandler

[Model index](README.md)

`com.alipay.iacqintegrationhub.channel.sdk.spi.notify.UnifiedNotificationHandler`

Channel-local verification and event identification for a shared webhook.

## Fields (including inherited fields)

| Field | Java type / nested definition | Source | Requirements / format | Business meaning |
| --- | --- | --- | --- | --- |

## Declared methods

- `void verify(UnifiedNotificationRequest request)` (default) - Verify the raw body and protocol headers for a plaintext webhook.
- `String verifyAndDecrypt(UnifiedNotificationRequest request)` (default) - Verify and return authenticated plaintext. The default verifies and returns the original body.
- `NotifyType identifyNotifyType(UnifiedNotificationRequest request)` - Identify a card authorization, online-bank payment, capture, refund, cancellation or dispute event from the verified body.

[Verified source revisions](../../12-evidence-and-maintenance.md)
