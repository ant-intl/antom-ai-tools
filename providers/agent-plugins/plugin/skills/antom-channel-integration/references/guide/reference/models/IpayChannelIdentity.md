# IpayChannelIdentity

[Model index](README.md) · [SPI index](../spi/README.md)

`com.alipay.iacqintegrationhub.channel.sdk.api.gateway.IpayChannelIdentity`

iPay protocol identity declared by the channel module, without domains, full paths or merchant key material.
The platform channel module supplies code constants; values are not read from external request bodies or headers.

Implements: `java.io.Serializable`.

## Fields (including inherited fields)

| Field | Java type / nested definition | Source | Requirements / format | Business meaning |
| --- | --- | --- | --- | --- |
| `aisGroup` | `String` | IpayChannelIdentity | Not specified by the SDK; confirm the applicable contract | Institution-group identity in the iPay path; distinct from the internal channelCode used for module lookup. |
| `channelId` | `String` | IpayChannelIdentity | Not specified by the SDK; confirm the applicable contract | Channel identity defined by the iPay protocol, replacing the channel placeholder in gateway path templates. |

Java declarations do not establish business requiredness or a default value. Validate the confirmed interface and institution contract.

## Declared methods

- `String getAisGroup()` — Return the module-configured institution group without reading request parameters or thread context.
- `String getChannelId()` — Return the module-configured iPay channel identity.

## Artifact reference

See the [bundled SDK 1.5.5 source and artifact baseline](../../12-evidence-and-maintenance.md).
