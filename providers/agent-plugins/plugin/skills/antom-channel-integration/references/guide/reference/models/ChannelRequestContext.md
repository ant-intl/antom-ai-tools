# ChannelRequestContext

[Model index](README.md) · [SPI index](../spi/README.md)

`com.alipay.iacqintegrationhub.channel.sdk.context.ChannelRequestContext`

Platform-owned identity for one synchronous adapter invocation. The host binds it before
invoking an adapter and clears it in finally. Never populate it from JSON business fields.
Plain ThreadLocal deliberately does not propagate identity to asynchronous tasks.

## Fields (including inherited fields)

| Field | Java type / nested definition | Source | Requirements / format | Business meaning |
| --- | --- | --- | --- | --- |
| `channelCode` | `String` | ChannelRequestContext | Not specified by the SDK; confirm the applicable contract | No description declared. |
| `merchantId` | `String` | ChannelRequestContext | Not specified by the SDK; confirm the applicable contract | No description declared. |
| `runtimeEnv` | `String` | ChannelRequestContext | Not specified by the SDK; confirm the applicable contract | No description declared. |

Java declarations do not establish business requiredness or a default value. Validate the confirmed interface and institution contract.

## Declared methods

- `void bind(String channelCode, String merchantId, String runTimeEnv)` — Bind this invocation's identity; there is no nested context or restoration.
- `void clear()` — Always called by the invocation owner in finally to avoid thread-pool leakage.
- `ChannelRequestContext current()`
- `String getChannelCode()`
- `String getMerchantId()`
- `String getRuntimeEnv()` — May be absent; consumers must not interpret an unknown environment as a test environment.

## Artifact reference

See the [bundled SDK 1.5.5 source and artifact baseline](../../12-evidence-and-maintenance.md).
