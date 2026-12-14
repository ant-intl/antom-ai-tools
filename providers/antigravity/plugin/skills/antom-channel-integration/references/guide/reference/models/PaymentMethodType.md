# PaymentMethodType

[Model index](README.md) · [SPI index](../spi/README.md)

`com.alipay.iacqintegrationhub.channel.sdk.enums.PaymentMethodType`

Payment method type enumeration.

## Fields (including inherited fields)

| Field | Java type / nested definition | Source | Requirements / format | Business meaning |
| --- | --- | --- | --- | --- |
| `code` | `String` | PaymentMethodType | Not specified by the SDK; confirm the applicable contract | No description declared. |

Java declarations do not establish business requiredness or a default value. Validate the confirmed interface and institution contract.

## Enum values

| Name | Constructor arguments | Description |
| --- | --- | --- |
| `CARD` | "CARD" | Card payment |
| `APPLEPAY` | "APPLEPAY" | Apple Pay |
| `GOOGLEPAY` | "GOOGLEPAY" | Google Pay |
| `ALIPAY_CN` | "ALIPAY_CN" | Alipay China |
| `ALIPAY_HK` | "ALIPAY_HK" | Alipay Hong Kong |
| `GCASH` | "GCASH" | GCash e-wallet |
| `DANA` | "DANA" | DANA e-wallet |
| `KAKAOPAY` | "KAKAOPAY" | KakaoPay e-wallet |
| `TRUEMONEY` | "TRUEMONEY" | TrueMoney e-wallet |
| `TNG` | "TNG" | Touch 'n Go e-wallet |
| `ONLINEBANKING_YAPILY` | "ONLINEBANKING_YAPILY" | Online banking via Yapily |
| `BANCONTACT` | "BANCONTACT" | Bancontact |
| `IDEAL` | "IDEAL" | iDEAL |
| `SOFORT` | "SOFORT" | Sofort |
| `GIROPAY` | "GIROPAY" | Giropay |
| `EPS` | "EPS" | EPS |
| `MULTIBANCO` | "MULTIBANCO" | Multibanco |
| `BLIK` | "BLIK" | BLIK |
| `MBWAY` | "MBWAY" | MB WAY |
| `PAYPAL` | "PAYPAL" | PayPal |
| `WECHATPAY` | "WECHATPAY" | WeChat Pay |

## Declared methods

- `PaymentMethodType getByCode(String code)` — Get enum by code.

## Artifact reference

See the [bundled SDK 1.5.5 source and artifact baseline](../../12-evidence-and-maintenance.md).
