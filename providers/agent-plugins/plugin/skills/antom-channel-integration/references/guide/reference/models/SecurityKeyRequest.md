# SecurityKeyRequest

[Model index](README.md) · [SPI index](../spi/README.md)

`com.alipay.iacqintegrationhub.channel.sdk.api.security.SecurityKeyRequest`

Look up one item for the merchant bound to the current adapter invocation. Use ChannelRequestContext.current().getMerchantId() without a subject prefix. The platform adds AIS_ALIPAY_.

Implements: `java.io.Serializable`.

## Fields (including inherited fields)

| Field | Java type / nested definition | Source | Requirements / format | Business meaning |
| --- | --- | --- | --- | --- |
| `merchantId` | `String` | SecurityKeyRequest | Required by the platform | Must match ChannelRequestContext.current().getMerchantId(). Supply the business identifier without a subject prefix. |
| `purpose` | `SecurityKeyPurpose` → [SecurityKeyPurpose](SecurityKeyPurpose.md) | SecurityKeyRequest | Required by the platform | Purpose of the lookup. VERIFY uses the SIGN scene and DECRYPT uses ENCRYPT. |
| `keyAlgorithm` | `SecurityKeyAlgorithm` → [SecurityKeyAlgorithm](SecurityKeyAlgorithm.md) | SecurityKeyRequest | Required by the platform | Algorithm name registered with IBCM for this material. |
| `keyType` | `SecurityKeyType` → [SecurityKeyType](SecurityKeyType.md) | SecurityKeyRequest | Optional | Select the registered material type. Omit to infer it from the purpose and algorithm. For AUTH credentials request USER_NAME and PASSWORD separately. |

Java declarations do not establish business requiredness or a default value. Validate the confirmed interface and institution contract.

## Artifact reference

See the [bundled SDK 1.5.5 source and artifact baseline](../../12-evidence-and-maintenance.md).
