# BaseIpayRequest

[Model index](README.md) · [SPI index](../spi/README.md)

`com.alipay.iacqintegrationhub.channel.sdk.spi.base.BaseIpayRequest`

Base class for iPay gateway requests.

<p>Adapters map channel notifications into concrete subclasses. The platform selects the iPay path by notification type and module identity, so these requests do not carry channelCode/path.
The gateway client overwrites domain with platform configuration before invocation.</p>

## Fields (including inherited fields)

| Field | Java type / nested definition | Source | Requirements / format | Business meaning |
| --- | --- | --- | --- | --- |
| `requestHeaders` | `Map<String, String>` | BaseIpayRequest | Not specified by the SDK; confirm the applicable contract | Request-header context from the notification source. The gateway client additionally prepares the target headers for iPay. Internal context only; excluded from iPay JSON serialization by `@JSONField(serialize = false)`. |
| `rawBody` | `String` | BaseIpayRequest | Not specified by the SDK; confirm the applicable contract | Original payload text retained during mapping; not the final serialized body sent to iPay. Internal context only; excluded from iPay JSON serialization by `@JSONField(serialize = false)`. |
| `domain` | `String` | BaseIpayRequest | Not specified by the SDK; confirm the applicable contract | Actual iPay base address populated by the platform gateway client; setting this field in an adapter cannot change platform egress. Internal context only; excluded from iPay JSON serialization by `@JSONField(serialize = false)`. |

Java declarations do not establish business requiredness or a default value. Validate the confirmed interface and institution contract.

## Artifact reference

See the [bundled SDK 1.5.5 source and artifact baseline](../../12-evidence-and-maintenance.md).
