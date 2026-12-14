# Env

[Model index](README.md) · [SPI index](../spi/README.md)

`com.alipay.iacqintegrationhub.channel.sdk.model.base.Env`

Environment information about where the order is placed.

## Fields (including inherited fields)

| Field | Java type / nested definition | Source | Requirements / format | Business meaning |
| --- | --- | --- | --- | --- |
| `terminalType` | `String` | Env | Not specified by the SDK; confirm the applicable contract | Terminal type. Valid values: APP, WEB, WAP. |
| `osType` | `String` | Env | Not specified by the SDK; confirm the applicable contract | Device operating-system type, such as "IOS" or "ANDROID". |
| `clientIp` | `String` | Env | Not specified by the SDK; confirm the applicable contract | Client IP address. |
| `ipCountryCode` | `String` | Env | Not specified by the SDK; confirm the applicable contract | Country code associated with the client IP address. |
| `colorDepth` | `Integer` | Env | Not specified by the SDK; confirm the applicable contract | Color depth. |
| `screenHeight` | `Integer` | Env | Not specified by the SDK; confirm the applicable contract | Screen height. |
| `screenWidth` | `Integer` | Env | Not specified by the SDK; confirm the applicable contract | Screen width. |
| `timeZoneOffset` | `Integer` | Env | Not specified by the SDK; confirm the applicable contract | Time-zone offset. |
| `deviceLanguage` | `String` | Env | Not specified by the SDK; confirm the applicable contract | Device language. |
| `deviceId` | `String` | Env | Not specified by the SDK; confirm the applicable contract | Device ID. |
| `browserInfo` | `BrowserInfo` → [BrowserInfo](BrowserInfo.md) | Env | Not specified by the SDK; confirm the applicable contract | Browser information. |

Java declarations do not establish business requiredness or a default value. Validate the confirmed interface and institution contract.

## Artifact reference

See the [bundled SDK 1.5.5 source and artifact baseline](../../12-evidence-and-maintenance.md).
