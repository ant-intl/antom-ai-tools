# AcsUrlCallbackResponse

[Model index](README.md) · [SPI index](../spi/README.md)

`com.alipay.iacqintegrationhub.channel.sdk.api.gateway.response.AcsUrlCallbackResponse`

Gateway result and redirect address for an ACS or online-bank browser return.

Extends: `BaseResponse` → [BaseResponse](BaseResponse.md).

## Fields (including inherited fields)

| Field | Java type / nested definition | Source | Requirements / format | Business meaning |
| --- | --- | --- | --- | --- |
| `result` | `Result` → [Result](Result.md) | BaseResponse | Not specified by the SDK; confirm the applicable contract | Unified result of the operation. |
| `businessId` | `String` | AcsUrlCallbackResponse | Not specified by the SDK; confirm the applicable contract | Business ID. |
| `iopengwSystemInnerRedirectionUrl` | `String` | AcsUrlCallbackResponse | Not specified by the SDK; confirm the applicable contract | Iopengw system inner redirection URL. |

Java declarations do not establish business requiredness or a default value. Validate the confirmed interface and institution contract.

## Artifact reference

See the [bundled SDK 1.5.5 source and artifact baseline](../../12-evidence-and-maintenance.md).
