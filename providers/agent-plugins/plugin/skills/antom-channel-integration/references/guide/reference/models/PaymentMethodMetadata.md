# PaymentMethodMetadata

[Model index](README.md) · [SPI index](../spi/README.md)

`com.alipay.iacqintegrationhub.channel.sdk.model.payment.PaymentMethodMetadata`

Payment method metadata object.

## Fields (including inherited fields)

| Field | Java type / nested definition | Source | Requirements / format | Business meaning |
| --- | --- | --- | --- | --- |
| `cardNo` | `String` | PaymentMethodMetadata | Not specified by the SDK; confirm the applicable contract | Card number (encrypted or tokenized). |
| `cardholderName` | `String` | PaymentMethodMetadata | Not specified by the SDK; confirm the applicable contract | Cardholder name. |
| `expiryYear` | `String` | PaymentMethodMetadata | Not specified by the SDK; confirm the applicable contract | Card expiry year. |
| `expiryMonth` | `String` | PaymentMethodMetadata | Not specified by the SDK; confirm the applicable contract | Card expiry month (two digits). |
| `billingAddress` | `Address` → [Address](Address.md) | PaymentMethodMetadata | Not specified by the SDK; confirm the applicable contract | Billing address. |
| `is3DSAuthentication` | `Boolean` | PaymentMethodMetadata | Not specified by the SDK; confirm the applicable contract | Whether 3DS authentication is required. |
| `cvv` | `String` | PaymentMethodMetadata | Not specified by the SDK; confirm the applicable contract | Security code (CVV/CVC). |
| `cardholderNameInfo` | `UserName` → [UserName](UserName.md) | PaymentMethodMetadata | Not specified by the SDK; confirm the applicable contract | Structured cardholder name. |
| `billingName` | `UserName` → [UserName](UserName.md) | PaymentMethodMetadata | Not specified by the SDK; confirm the applicable contract | Name of the billing party. |
| `billingEmail` | `String` | PaymentMethodMetadata | Not specified by the SDK; confirm the applicable contract | Billing email address. |
| `billingPhoneNo` | `String` | PaymentMethodMetadata | Not specified by the SDK; confirm the applicable contract | Billing phone number. |
| `cardBrand` | `String` | PaymentMethodMetadata | Not specified by the SDK; confirm the applicable contract | Card brand code. |
| `threeDSChallengeIndicator` | `String` | PaymentMethodMetadata | Not specified by the SDK; confirm the applicable contract | 3DS challenge indicator. |
| `networkToken` | `String` | PaymentMethodMetadata | Not specified by the SDK; confirm the applicable contract | Network-token card number. |
| `networkTokenExpiry` | `String` | PaymentMethodMetadata | Not specified by the SDK; confirm the applicable contract | Network-token expiry. |
| `networkTokenCryptogram` | `String` | PaymentMethodMetadata | Not specified by the SDK; confirm the applicable contract | Network-token transaction authentication cryptogram. |
| `cardTokenType` | `String` | PaymentMethodMetadata | Not specified by the SDK; confirm the applicable contract | Card-token or card-reference type, for example ALIPAY_CARD_INDEX or PAYMENT_TOKEN. |
| `useNetworkTokenFlag` | `Boolean` | PaymentMethodMetadata | Not specified by the SDK; confirm the applicable contract | Whether this transaction uses a network token. |
| `outerThreeDSCertified` | `Boolean` | PaymentMethodMetadata | Not specified by the SDK; confirm the applicable contract | Flag selecting the 3DS result context used by this payment. |
| `outerThreeDSResult` | `ThreeDSResult` → [ThreeDSResult](ThreeDSResult.md) | PaymentMethodMetadata | Not specified by the SDK; confirm the applicable contract | Selected 3DS authentication result for this payment. |
| `merchantThreeDSResult` | `ThreeDSResult` → [ThreeDSResult](ThreeDSResult.md) | PaymentMethodMetadata | Not specified by the SDK; confirm the applicable contract | Independent MPI authentication result supplied by the merchant. |
| `instCardToken` | `String` | PaymentMethodMetadata | Not specified by the SDK; confirm the applicable contract | Institution stored-card token. |
| `cardCryptogram` | `String` | PaymentMethodMetadata | Not specified by the SDK; confirm the applicable contract | Authentication cryptogram for the card or wallet payment credential. |
| `cardEci` | `String` | PaymentMethodMetadata | Not specified by the SDK; confirm the applicable contract | Electronic commerce indicator for the card or wallet payment credential. |
| `cardNoType` | `String` | PaymentMethodMetadata | Not specified by the SDK; confirm the applicable contract | Card-number form code, for example PAN, DPAN or CARD_NT. |
| `cardAuthMethod` | `String` | PaymentMethodMetadata | Not specified by the SDK; confirm the applicable contract | Authentication-method code for the card payment credential. |
| `localIdentityNumber` | `String` | PaymentMethodMetadata | Not specified by the SDK; confirm the applicable contract | Local identity number of the payer. |
| `instPaymentToken` | `String` | PaymentMethodMetadata | Not specified by the SDK; confirm the applicable contract | Institution payment-stage payment or session reference. |
| `paymentCode` | `String` | PaymentMethodMetadata | Not specified by the SDK; confirm the applicable contract | User payment code or authorization code for a non-card payment. |

Java declarations do not establish business requiredness or a default value. Validate the confirmed interface and institution contract.

## Artifact reference

See the [bundled SDK 1.5.5 source and artifact baseline](../../12-evidence-and-maintenance.md).
