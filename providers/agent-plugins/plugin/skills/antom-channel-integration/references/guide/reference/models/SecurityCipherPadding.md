# SecurityCipherPadding

[Model index](README.md) · [SPI index](../spi/README.md)

`com.alipay.iacqintegrationhub.channel.sdk.api.security.SecurityCipherPadding`

Padding identifiers matching IBCM AlgorithmPadding, subject to algorithm/runtime support.

## Fields (including inherited fields)

| Field | Java type / nested definition | Source | Requirements / format | Business meaning |
| --- | --- | --- | --- | --- |

Java declarations do not establish business requiredness or a default value. Validate the confirmed interface and institution contract.

## Enum values

| Name | Constructor arguments | Description |
| --- | --- | --- |
| `PKCS5Padding` |  | Symmetric block padding. |
| `PKCS7Padding` |  | Symmetric block padding requiring an appropriate installed crypto implementation. |
| `PKCS1Padding` |  | RSA PKCS#1 v1.5; use only when the institution protocol requires it. |
| `NoPadding` |  | No padding; required for GCM, CTR and CFB. |
| `ISO10126Padding` |  | Legacy symmetric padding; support depends on the runtime. |
| `SSL3Padding` |  | Legacy padding retained to match the IBCM catalog; support depends on the runtime. |
| `OAEPPadding` |  | RSA OAEP with runtime defaults; prefer one of the explicit digest variants. |
| `OAEPWithSHA_256AndMGF1Padding` |  | IBCM RSA OAEP: SHA-256 with MGF1-SHA256 and an empty label. |
| `OAEPWithSHA_1AndMGF1Padding` |  | IBCM RSA OAEP: SHA-1 with MGF1-SHA1 and an empty label. |

## Artifact reference

See the [bundled SDK 1.5.5 source and artifact baseline](../../12-evidence-and-maintenance.md).
