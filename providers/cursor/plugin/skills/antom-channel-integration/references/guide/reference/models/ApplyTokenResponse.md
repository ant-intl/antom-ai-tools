# ApplyTokenResponse

[Model index](README.md) · [SPI index](../spi/README.md)

`com.alipay.iacqintegrationhub.channel.sdk.spi.vault.response.ApplyTokenResponse`

Apply token response object.

Extends: `BaseResponse` → [BaseResponse](BaseResponse.md).

Implements: `com.alipay.iacqintegrationhub.channel.sdk.spi.base.TransparentInfoResponse`.

## Fields (including inherited fields)

| Field | Java type / nested definition | Source | Requirements / format | Business meaning |
| --- | --- | --- | --- | --- |
| `result` | `Result` → [Result](Result.md) | BaseResponse | Not specified by the SDK; confirm the applicable contract | Unified result of the operation. |
| `accessToken` | `String` | ApplyTokenResponse | Not specified by the SDK; confirm the applicable contract | Access token for authorized deduction. |
| `accessTokenExpiryTime` | `String` | ApplyTokenResponse | Not specified by the SDK; confirm the applicable contract | Access token expiry time (ISO 8601). |
| `refreshToken` | `String` | ApplyTokenResponse | Not specified by the SDK; confirm the applicable contract | Refresh token. |
| `refreshTokenExpiryTime` | `String` | ApplyTokenResponse | Not specified by the SDK; confirm the applicable contract | Refresh token expiry time (ISO 8601). |
| `pspCustomerInfo` | `PspCustomerInfo` → [PspCustomerInfo](PspCustomerInfo.md) | ApplyTokenResponse | Not specified by the SDK; confirm the applicable contract | PSP customer info. |
| `transparentInfo` | `String` | ApplyTokenResponse | Not specified by the SDK; confirm the applicable contract | Channel information reusable across related business operations. Upstream owns persistence, correlation and merging across operations. |

Java declarations do not establish business requiredness or a default value. Validate the confirmed interface and institution contract.

## Declared methods

- `void putTransparentInfo(String key, Object value)` — Add or replace one literal key while preserving other JSON-object members. Empty content is treated as an empty object; parsing or serialization failure preserves the original field and throws. The value may be null, an object or an array.

## Artifact reference

See the [bundled SDK 1.5.5 source and artifact baseline](../../12-evidence-and-maintenance.md).
