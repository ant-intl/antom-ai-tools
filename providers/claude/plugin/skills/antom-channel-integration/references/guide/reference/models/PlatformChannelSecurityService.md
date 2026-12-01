# PlatformChannelSecurityService

[Model index](README.md) · [SPI index](../spi/README.md)

`com.alipay.iacqintegrationhub.channel.sdk.api.security.PlatformChannelSecurityService`

Platform security operations using the latest active merchant key.
Adapters compose canonical text; the platform owns subject construction and key lookup.
Each operation has a dedicated request and does not accept historical key versions.

## Fields (including inherited fields)

| Field | Java type / nested definition | Source | Requirements / format | Business meaning |
| --- | --- | --- | --- | --- |

Java declarations do not establish business requiredness or a default value. Validate the confirmed interface and institution contract.

## Declared methods

- `String sign(SecuritySignRequest request)` — Select the latest signing key and delegate signature calculation to IBCM.

@param request merchant, signing algorithm and exact canonical text
@return unchanged IBCM signature: HMAC_SHA256 uses lowercase HEX;
        current other enabled algorithms use Base64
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
- `SecurityKeyMaterial queryKey(SecurityKeyRequest request)` — Obtain one latest active key for custom in-process calculation, preserving the platform request context.
Missing material throws instead of returning null. Returned version is metadata, not a selector.
Material retains its stored format and must never be logged, persisted by the adapter or sent in a message.
@param request merchant, computation purpose and key classification
@return one key material for local custom calculation

## Artifact reference

See the [bundled SDK 1.5.5 source and artifact baseline](../../12-evidence-and-maintenance.md).
