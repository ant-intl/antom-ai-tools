# ResultCodeService

[Model index](README.md) · [SPI index](../spi/README.md)

`com.alipay.iacqintegrationhub.channel.sdk.api.error.ResultCodeService`

Contract for mapping channel result codes to a platform Result, implemented through platform queries to parameter-center AisResultCodeConfig.
Multilevel original codes are matched as one combined query value; individual levels are not independently classified as successful. api limits configuration applicability.
The current platform implementation returns UNKNOWN for no match or an unsuccessful query response; exceptions thrown during invocation still propagate.

## Fields (including inherited fields)

| Field | Java type / nested definition | Source | Requirements / format | Business meaning |
| --- | --- | --- | --- | --- |

Java declarations do not establish business requiredness or a default value. Validate the confirmed interface and institution contract.

## Declared methods

- `Result mapping(String channelCode, String channelResultCode, String channelResultMsg, String api)` — Look up a standard platform result using a single channel result code.

@param channelCode platform channel identity matching the result-code configuration
@param channelResultCode original channel result code in its protocol format
@param channelResultMsg original channel message, used as the standard message on a match; do not append sensitive payloads
@param api API identifier used by parameter-center configuration; it need not equal the entry-point operation name
@return standard platform result code and status; not a replacement for payment or refund business status
- `Result mapping(String channelCode, String channelResultCode, String secondResultCode, String channelResultMsg, String api)` — Query using a combined primary|secondary code; parameter-center configuration must use the same combined value.

@param channelCode platform channel identity
@param channelResultCode primary channel result code
@param secondResultCode secondary channel result code, not the result of a separate API call
@param channelResultMsg channel result message retained on a match
@param api API scope identifier in parameter-center configuration
@return one standard Result for the combined codes, or UNKNOWN if unmatched
- `Result mapping(String channelCode, String channelResultCode, String secondResultCode, String thirdResultCode, String channelResultMsg, String api)` — Query using primary|secondary|tertiary codes for protocols with multilevel result codes.

@param channelCode platform channel identity
@param channelResultCode primary channel result code
@param secondResultCode secondary channel result code
@param thirdResultCode tertiary channel result code
@param channelResultMsg channel result message retained on a match
@param api API scope identifier in parameter-center configuration
@return one standard Result for the combined codes, or UNKNOWN if unmatched

## Artifact reference

See the [bundled SDK 1.5.5 source and artifact baseline](../../12-evidence-and-maintenance.md).
