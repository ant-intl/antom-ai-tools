# AIS SDK security API reference

[Implementation guide](../05-security.md) · [Request context](context.md) · [Java examples](#minimal-example)

Inject `PlatformChannelSecurityService` from `com.alipay.iacqintegrationhub.channel.sdk.api.security`. The host implements it. Each method has its own request type. Supply `ChannelRequestContext.current().getMerchantId()` on the current invocation thread for every method except `digest`. Never select the merchant from a business field or supply a subject, tenant, issuer, holder or key version.

## Method index

[sign](#sign) · [verify](#verify) · [encrypt](#encrypt) · [decrypt](#decrypt) · [digest](#digest) · [queryKey](#queryKey)

<a id="sign"></a>

## sign

`String sign(SecuritySignRequest request)`

### Request

| Field | Type | Requirement |
| --- | --- | --- |
| merchantId | String | Required even with an explicit signing key |
| algorithm | SecuritySignAlgorithm | Match the protocol, including signature encoding |
| content | String | Exact nonblank canonical input. `RSA2Base64` takes standard Base64 of the bytes to sign |
| keyBase64 | String | Omit or set to null for managed signing. Only pass standard Base64 of raw signing key bytes when the protocol requires an explicit runtime key. Blank or malformed input fails without fallback |

### Response

`HMAC_SHA256` returns lowercase hexadecimal. All other enabled algorithms, including `HMAC_SHA256_BASE64` and `RSA1_HEX`, return Base64. Apply institution-specific prefixes or wire conversions once. HMAC and `RSA1_HEX` require a UTF-8 runtime default charset.

### Managed signing and verification registrations

| Computation algorithm | Key registration |
| --- | --- |
| `RSA2`, `RSA512`, `RSA2Base64`, `SHA256withRSA_PSS` | `RSA2` |
| `HMAC_SHA256`, `HMAC_SHA256_BASE64` | `HMAC_SHA256` |
| `HMAC_SHA384_BASE64`, `HMAC_SHA512_BASE64` | `HMAC_SHA384`, `HMAC_SHA512` respectively |
| Other enabled signature algorithms | The same name as the computation algorithm |

The platform resolves this table internally. For direct `queryKey` calls, use the actual registered algorithm. Keep the `ECC_P256v1` and `SECP256K1` curves distinct.

<a id="verify"></a>

## verify

`boolean verify(SecurityVerifyRequest request)`

### Request

| Field | Type | Requirement |
| --- | --- | --- |
| merchantId | String | Required context merchant |
| algorithm | SecuritySignAlgorithm | Algorithm required for this incoming message |
| content | String | Original canonical input, with the same input encoding rules as `sign` |
| signature | String | Required native signature. Validate and remove any required wire prefix first |

### Response

Only `true` authenticates the covered input. A mismatch or an internal calculation failure may return `false`. Validation and key lookup can throw. Stop processing in either failure case. Verification always uses managed material. The SDK has no explicit-key verification parameter.

<a id="encrypt"></a>

## encrypt

`String encrypt(SecurityEncryptRequest request)`

### Request

| Field | Type | Requirement |
| --- | --- | --- |
| merchantId | String | Required context merchant |
| cipherType | SecurityCipherType | Must match the algorithm's symmetric or asymmetric classification |
| algorithm | SecurityCipherAlgorithm | Match the exact protocol variant |
| content | String | Non-null. `CMS_BASE64_DESded`, `SM4` and `SM2_CITICSH` take Base64. `SM4_BOCSZ` takes text |
| parameters | SecurityCipherParameters | Supply only applicable options. Keep keys and passphrases out of this object |

### Response

The result is the native ciphertext. A block cipher leaves IV transport to the adapter. PGP returns armored text or Base64 of the binary packet.

<a id="decrypt"></a>

## decrypt

`String decrypt(SecurityDecryptRequest request)`

### Request

| Field | Type | Requirement |
| --- | --- | --- |
| merchantId | String | Required context merchant |
| cipherType | SecurityCipherType | Must match the selected algorithm |
| algorithm | SecurityCipherAlgorithm | Match the incoming protocol |
| ciphertext | String | Nonblank standard Base64, except armored PGP text |
| parameters | SecurityCipherParameters | Reconstruct parameters from the authenticated protocol, including the received IV and matching AAD |

### Response

`SM2` and `SM2_CITICSH` return Base64 of the plaintext. Other variants return text. On decryption or authentication failure, terminate processing without any plaintext fallback.

## SecurityCipherParameters

| Field | Type | Applicability |
| --- | --- | --- |
| mode | SecurityCipherMode | Required for AES, DES, DESede, RSA2, SM4 and SM4_BOCSZ. RSA2 requires ECB |
| padding | SecurityCipherPadding | Required for the same algorithms. GCM, CTR and CFB require NoPadding |
| ivBase64 | String | Omit for ECB. CBC, CFB and CTR need Base64 of one block (8 bytes for DES/DESede, 16 for AES/SM4 variants). GCM needs a nonempty Base64-encoded nonce of the protocol length |
| tagBitLength | Integer | Required for GCM only. Choose 96, 104, 112, 120 or 128 bits |
| aad | String | Optional GCM-only authentication text. Match exactly on decryption |
| convert2C1C3C2 | Boolean | SM2_CITICSH decryption only. Null or true selects ASN.1 conversion to C1C3C2. False selects the hex-representation path |
| pgp | SecurityPgpParameters | Required for PGP only |

Never reuse a GCM or CTR nonce under a given key. Omit block options for PGP, CMS and SM2 variants. An enum value alone cannot establish support for a particular algorithm, mode and padding combination. Check the runtime and institution vectors.

## SecurityPgpParameters

| Field | Type | Applicability |
| --- | --- | --- |
| encryptAlgorithm | SecurityPgpCipherAlgorithm | Required for encryption. Omit for decryption |
| signAndVerify | boolean | Sign during encryption or verify during decryption |
| signHashAlgorithm | SecurityPgpHashAlgorithm | Required only for signed encryption. Omit otherwise |
| armor | boolean | True for armored text, false for Base64 of a binary packet |

The platform obtains keys and private-key passphrases. Decryption reads the cipher and hash algorithms from the packet.

<a id="digest"></a>

## digest

`String digest(SecurityDigestRequest request)`

### Request

| Field | Type | Requirement |
| --- | --- | --- |
| algorithm | SecurityDigestAlgorithm | Required SHA256, SHA384 or SHA512 |
| content | String | UTF-8 text. Null is treated as empty |
| encoding | SecurityEncoding | HEX or BASE64. Defaults to BASE64 |

### Response

Returns lowercase hex or standard Base64 of the digest. This operation performs no key lookup or identity verification.

<a id="queryKey"></a>

## queryKey

`SecurityKeyMaterial queryKey(SecurityKeyRequest request)`

### Request

| Field | Type | Requirement |
| --- | --- | --- |
| merchantId | String | Must match the current invocation's merchant. The service rejects a mismatch |
| purpose | SecurityKeyPurpose | Required. VERIFY uses the SIGN registration, DECRYPT uses ENCRYPT. The other purposes use their matching registration |
| keyAlgorithm | SecurityKeyAlgorithm | Registered algorithm. Deprecated aliases `ECC_P256` and `ECC_P384` resolve to `ECC_P256v1` and `ECC_P384v1` |
| keyType | SecurityKeyType | Optional. Omit for inference by purpose and algorithm. Specify it for an exact material type |

### Material selection

- For asymmetric operations, SIGN and DECRYPT use the platform private key. VERIFY and ENCRYPT use the institution public key. A contrary public/private selection fails. `PUBLIC_KEY` and `PRIVATE_KEY` are aliases for `PUBLIC` and `PRIVATE`.
- For inferred shared material, the platform resolves the registration (typically `SecretKey` or `SALT` for a digest registration). Explicit `SYMMETRIC_KEY` and `SecretKey` select distinct registrations. Preserve spelling and case.
- `USER_NAME` and `PASSWORD` require `AUTH`. Query each separately for the same merchant and registered algorithm. Use `COMMON`, `PGP` or `SIGNANDENCRYPT` only for an established registration.

### Response

The service returns one current `SecurityKeyMaterial`. Missing material throws. Use it only for the required in-process operation. Never log, serialize, persist or forward the material.

| Field | Type | Meaning |
| --- | --- | --- |
| value | String | Original stored representation. Decode once according to the confirmed storage contract |
| codeType | String | Nullable encoding metadata, e.g. `BASE64_ENCODE`, `HEX_ENCODE` or `PLAIN_TEXT`. If absent or unrecognized, require a confirmed encoding before use |
| keyVersion | String | Version selected by the platform, for output only |
| keyType | SecurityKeyType | Explicit selection or inferred category. An inferred shared result may report `SYMMETRIC_KEY` |
| keyAlgorithm | SecurityKeyAlgorithm | Algorithm requested by the caller |

## Algorithms and parameters

Signing, encryption and key registration use independent catalogs. The SDK exposes 16 signature algorithms, 12 cipher algorithms and 60 key algorithm names including two deprecated aliases. Keep legacy algorithms such as SHA-1, MD5 and DES limited to explicitly required compatibility cases.

## SecurityCipherAlgorithm

`AES`, `DES`, `DESede`, `RSA2`, `PGP`, `CMS_DESded`, `CMS_BASE64_DESded`, `SM2`, `SM2_CBMC`, `SM2_CITICSH`, `SM4`, `SM4_BOCSZ`.

## SecurityCipherType

`SYMMETRIC`, `ASYMMETRIC`.

## SecurityDigestAlgorithm

`SHA256`, `SHA384`, `SHA512`.

## SecurityEncoding

`BASE64`, `HEX`.

## SecurityKeyAlgorithm

`RSA2`, `HMAC_SHA256`, `HMAC_SHA384`, `HMAC_SHA512`, `ECC_P256`, `ECC_P384`, `AES`, `MD5`, `MD2`, `SHA_1_DIGEST`, `SHA256`, `SHA224`, `SHA384`, `SHA512`, `HMAC_SHA1_BASE64`, `HMAC_SHA224_BASE64`, `HMAC_SHA256_BASE64`, `HMAC_SHA384_BASE64`, `HMAC_SHA512_BASE64`, `HMAC_MD5_BASE64`, `DESede`, `DES`, `HTTP_BASIC`, `COMMON`, `SM4_SHRCCN`, `SM3`, `SM4`, `SM4_BOCSZ`, `USER_AUTH`, `APP_AUTH`, `ONE_KEY_AUTH`, `SM2`, `SM2_CBMC`, `SM2_PABC`, `SM2_CBM`, `SM2_CITICSH`, `SM2_BOCSZ`, `SM2_BJCN`, `SM2_SPDBANK`, `SM2_SHRCCN`, `ECC_P256v1`, `RSAMD5`, `ECC_P512v1`, `SECP256K1`, `SECP256R1`, `RSA1`, `CMS_BASE64_DESded`, `ED25519`, `RSA2Base64`, `RSA512`, `PGPSHA256`, `ECC_P384v1`, `ECC_P192v1`, `PGP`, `CMS_DESded`, `CMS_RSA1`, `CMS_RSA2`, `CMS_RSA512`, `RSA1_HEX`, `SHA256withRSA_PSS`.

## SecurityKeyPurpose

`SIGN`, `VERIFY`, `ENCRYPT`, `DECRYPT`, `AUTH`, `COMMON`, `PGP`, `SIGNANDENCRYPT`.

## SecurityKeyType

`PUBLIC_KEY`, `PRIVATE_KEY`, `SYMMETRIC_KEY`, `USER_NAME`, `PASSWORD`, `PUBLIC`, `PRIVATE`, `SALT`, `SecretKey`, `PRIVATE_PWD`, `KEY_ID`.

## SecuritySignAlgorithm

`RSA1`, `RSA1_HEX`, `RSA2`, `RSA512`, `RSAMD5`, `HMAC_SHA256`, `HMAC_SHA1_BASE64`, `HMAC_SHA224_BASE64`, `HMAC_SHA256_BASE64`, `HMAC_SHA384_BASE64`, `HMAC_SHA512_BASE64`, `HMAC_MD5_BASE64`, `ECC_P256v1`, `RSA2Base64`, `SHA256withRSA_PSS`, `SECP256K1`.

## SecurityCipherMode

`CBC`, `ECB`, `GCM`, `CFB`, `CTR`.

## SecurityCipherPadding

`PKCS5Padding`, `PKCS7Padding`, `PKCS1Padding`, `NoPadding`, `ISO10126Padding`, `SSL3Padding`, `OAEPPadding`, `OAEPWithSHA_256AndMGF1Padding`, `OAEPWithSHA_1AndMGF1Padding`.

## SecurityPgpCipherAlgorithm

`CAST5`, `AES_128`, `AES_192`, `AES_256`, `IDEA`, `TRIPLE_DES`, `BLOWFISH`, `SAFER`, `DES`, `TWOFISH`, `CAMELLIA_128`, `CAMELLIA_192`, `CAMELLIA_256`.

## SecurityPgpHashAlgorithm

`MD5`, `SHA1`, `SHA256`, `SHA384`, `SHA512`, `SHA224`, `RIPEMD160`, `DOUBLE_SHA`, `MD2`, `TIGER_192`, `HAVAL_5_160`.

## Minimal example

Use only the methods that match the institution contract. This example assumes HMAC-SHA256 with Base64 output, an independent SHA-256 digest if required, AES-GCM with a 12-byte nonce and a 128-bit tag, and an optional HTTP_BASIC registration. These choices are examples. Obtain the component's service from the host through constructor injection.

```java
import com.alipay.iacqintegrationhub.channel.sdk.api.security.*;
import com.alipay.iacqintegrationhub.channel.sdk.context.ChannelRequestContext;
import java.security.SecureRandom;
import java.util.Base64;

final class InstitutionSecurity {
    private final PlatformChannelSecurityService security;
    private final SecureRandom random = new SecureRandom();

    InstitutionSecurity(PlatformChannelSecurityService security) {
        this.security = security;
    }

    private String merchant() {
        return ChannelRequestContext.current().getMerchantId();
    }

    String signRequest(String outboundCanonicalText) {
        return security.sign(SecuritySignRequest.builder()
                .merchantId(merchant()).algorithm(SecuritySignAlgorithm.HMAC_SHA256_BASE64)
                .content(outboundCanonicalText).build());
    }

    void verifyInbound(String inboundCanonicalText, String nativeSignature) {
        boolean verified = security.verify(SecurityVerifyRequest.builder()
                .merchantId(merchant()).algorithm(SecuritySignAlgorithm.HMAC_SHA256_BASE64)
                .content(inboundCanonicalText).signature(nativeSignature).build());
        if (!verified) {
            throw new SecurityException("Institution signature verification failed");
        }
    }

    String bodyDigest(String body) {
        return security.digest(SecurityDigestRequest.builder()
                .algorithm(SecurityDigestAlgorithm.SHA256).encoding(SecurityEncoding.BASE64)
                .content(body).build());
    }

    private SecurityCipherParameters gcm(String ivBase64, String aad) {
        if (Base64.getDecoder().decode(ivBase64).length != 12) {
            throw new SecurityException("Invalid GCM nonce length");
        }
        return SecurityCipherParameters.builder()
                .mode(SecurityCipherMode.GCM).padding(SecurityCipherPadding.NoPadding)
                .ivBase64(ivBase64).tagBitLength(128).aad(aad).build();
    }

    static final class EncryptedBody {
        final String ivBase64;
        final String ciphertext;

        EncryptedBody(String ivBase64, String ciphertext) {
            this.ivBase64 = ivBase64;
            this.ciphertext = ciphertext;
        }
    }

    EncryptedBody encryptRequest(String plaintext, String aad) {
        byte[] nonce = new byte[12];
        random.nextBytes(nonce);
        String iv = Base64.getEncoder().encodeToString(nonce);
        String ciphertext = security.encrypt(SecurityEncryptRequest.builder()
                .merchantId(merchant()).cipherType(SecurityCipherType.SYMMETRIC)
                .algorithm(SecurityCipherAlgorithm.AES).parameters(gcm(iv, aad))
                .content(plaintext).build());
        return new EncryptedBody(iv, ciphertext);
    }

    String decryptInbound(String ciphertext, String receivedIv, String aad) {
        return security.decrypt(SecurityDecryptRequest.builder()
                .merchantId(merchant()).cipherType(SecurityCipherType.SYMMETRIC)
                .algorithm(SecurityCipherAlgorithm.AES).parameters(gcm(receivedIv, aad))
                .ciphertext(ciphertext).build());
    }

    SecurityKeyMaterial authMaterial(SecurityKeyType type) {
        if (type != SecurityKeyType.USER_NAME && type != SecurityKeyType.PASSWORD) {
            throw new IllegalArgumentException("Expected an AUTH credential type");
        }
        return security.queryKey(SecurityKeyRequest.builder()
                .merchantId(merchant()).purpose(SecurityKeyPurpose.AUTH)
                .keyAlgorithm(SecurityKeyAlgorithm.HTTP_BASIC).keyType(type).build());
    }
}
```

Map `EncryptedBody` into the specified wire envelope. Derive inbound canonical text from the actual response or notification. Run verification and decryption in the [documented order](../05-security.md#3-implement-the-actual-message-path). For a registered credential pair, call `authMaterial(SecurityKeyType.USER_NAME)` and `authMaterial(SecurityKeyType.PASSWORD)` separately within the invocation. Validate each result's `getCodeType()` before consuming `getValue()`.

Checked against the AIS SDK security package and the platform's `DefaultPlatformChannelSecurityService`, `IbcmSignatureOperations` and `LibraryEncryptionOperations`.
