# ServiceDigest

[Model index](README.md) · [SPI index](../spi/README.md)

`com.alipay.iacqintegrationhub.channel.sdk.api.log.ServiceDigest`

Service-call summary.

<p>The platform logging implementation controls field order; business code supplies structured data only.</p>

## Fields (including inherited fields)

| Field | Java type / nested definition | Source | Requirements / format | Business meaning |
| --- | --- | --- | --- | --- |
| `channelCode` | `String` | ServiceDigest | Not specified by the SDK; confirm the applicable contract | Owning channel, derived from platform module identity rather than arbitrary business headers. |
| `target` | `String` | ServiceDigest | Not specified by the SDK; confirm the applicable contract | Invocation target type: channel or ipay. |
| `service` | `String` | ServiceDigest | Not specified by the SDK; confirm the applicable contract | Service operation name, such as pay or notifyRefund, not a Java proxy class name. |
| `domain` | `String` | ServiceDigest | Not specified by the SDK; confirm the applicable contract | Interaction target base address. The logging implementation removes sensitive URL information. |
| `path` | `String` | ServiceDigest | Not specified by the SDK; confirm the applicable contract | Interaction path without complete query parameters. |
| `success` | `boolean` | ServiceDigest | Not specified by the SDK; confirm the applicable contract | Source of the compatibility summary Y/N value, representing the Facade/SPI result rather than the final inbound HTTP status. |
| `resultCode` | `String` | ServiceDigest | Not specified by the SDK; confirm the applicable contract | Standard result code. CODE_MAPPING detail logs separately preserve original channel error codes. |
| `resultMessage` | `String` | ServiceDigest | Not specified by the SDK; confirm the applicable contract | Standard result description, subject to masking and length limits on output. |
| `costMs` | `long` | ServiceDigest | Not specified by the SDK; confirm the applicable contract | Duration in milliseconds. If an outer observation scope exists, the final summary uses the duration of that whole scope. |
| `requestId` | `String` | ServiceDigest | Not specified by the SDK; confirm the applicable contract | Business request ID, which may be repeated or empty. The platform separately generates a unique log-invocation ID. |

Java declarations do not establish business requiredness or a default value. Validate the confirmed interface and institution contract.

## Artifact reference

See the [bundled SDK 1.5.5 source and artifact baseline](../../12-evidence-and-maintenance.md).
