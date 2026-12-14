# VaultService

[Model index](README.md) · [SPI index](../spi/README.md)

`com.alipay.iacqintegrationhub.channel.sdk.spi.vault.VaultService`

Vault SPI - Optional, implement if supporting token-based authorization/vaulting.

## Fields (including inherited fields)

| Field | Java type / nested definition | Source | Requirements / format | Business meaning |
| --- | --- | --- | --- | --- |

Java declarations do not establish business requiredness or a default value. Validate the confirmed interface and institution contract.

## Declared methods

- `ConsultResponse consult(ConsultRequest request)` — Obtain the next user action for authorization or binding of a payment asset.
- `ApplyTokenResponse applyToken(ApplyTokenRequest request)` — Exchange an authorization code or refresh token for an access token.
- `RevokeResponse revoke(RevokeRequest request)` — Revoke the token associated with an existing consent or binding.

## Artifact reference

See the [bundled SDK 1.5.5 source and artifact baseline](../../12-evidence-and-maintenance.md).
