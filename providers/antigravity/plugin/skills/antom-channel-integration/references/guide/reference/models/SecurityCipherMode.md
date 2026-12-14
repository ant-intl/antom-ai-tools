# SecurityCipherMode

[Model index](README.md) · [SPI index](../spi/README.md)

`com.alipay.iacqintegrationhub.channel.sdk.api.security.SecurityCipherMode`

Block modes understood by IBCM; not every algorithm supports every mode.

## Fields (including inherited fields)

| Field | Java type / nested definition | Source | Requirements / format | Business meaning |
| --- | --- | --- | --- | --- |

Java declarations do not establish business requiredness or a default value. Validate the confirmed interface and institution contract.

## Enum values

| Name | Constructor arguments | Description |
| --- | --- | --- |
| `CBC` |  | Cipher block chaining; requires an IV. |
| `ECB` |  | No IV; leaks repeated blocks in symmetric encryption. Use only if the protocol requires it. |
| `GCM` |  | Authenticated encryption; requires a unique nonce and authentication tag size. |
| `CFB` |  | Cipher feedback; requires an IV. |
| `CTR` |  | Counter mode; requires a unique counter/nonce. |

## Artifact reference

See the [bundled SDK 1.5.5 source and artifact baseline](../../12-evidence-and-maintenance.md).
