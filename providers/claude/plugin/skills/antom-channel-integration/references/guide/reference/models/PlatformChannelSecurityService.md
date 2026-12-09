# PlatformChannelSecurityService

[Model index](README.md) · [SPI index](../spi/README.md)

`com.alipay.iacqintegrationhub.channel.sdk.api.security.PlatformChannelSecurityService`

Adapters compose canonical text. The platform manages key lookup for the active merchant. Only sign accepts an optional caller-supplied key. Historical key versions cannot be selected.

## Fields (including inherited fields)

| Field | Java type / nested definition | Source | Requirements / format | Business meaning |
| --- | --- | --- | --- | --- |

Java declarations do not establish business requiredness or a default value. Validate the confirmed interface and institution contract.

## Declared methods

- `String sign(SecuritySignRequest request)` — Sign the exact canonical text with the supplied Base64 key or the latest managed signing key. The merchant is required in both cases. Keep the signature in its native algorithm format.
- `boolean verify(SecurityVerifyRequest request)` — Verify the original text using one latest active verification key, without historical fallback.
IBCM may also return false for internal verification failures; false does not uniquely identify a mismatch.
@param request merchant, algorithm, original text and signature in the selected algorithm's native format
@return IBCM verification result; platform validation and key lookup failures throw an exception
- `String encrypt(SecurityEncryptRequest request)` — Encrypt through IBCM; asymmetric encryption uses the institution public key.
@param request merchant, cipher category, algorithm, payload and algorithm-specific parameters
@return IBCM ciphertext, or armored/Base64 PGP packet; block-cipher IVs are not prepended
- `String decrypt(SecurityDecryptRequest request)` — Decrypt through IBCM; asymmetric decryption uses the platform private key.
@param request merchant, cipher category, algorithm, ciphertext and matching parameters
@return IBCM result: SM2 and SM2_CITICSH return Base64 plaintext; other algorithms return text
- `String digest(SecurityDigestRequest request)` — Calculate an unkeyed SHA digest without merchant identification or key lookup.
@param request digest algorithm, original text and output encoding
@return encoded digest; this cannot replace keyed signature verification
- `SecurityKeyMaterial queryKey(SecurityKeyRequest request)` — Look up one latest active item for the current merchant. An explicit keyType selects the registration. Otherwise the platform infers the type from purpose and algorithm. For AUTH credentials, query USER_NAME and PASSWORD separately. Missing material throws. Never log, persist or transmit the returned value as part of a business payload.

## Artifact reference

See the [bundled SDK 1.5.5 source and artifact baseline](../../12-evidence-and-maintenance.md).
