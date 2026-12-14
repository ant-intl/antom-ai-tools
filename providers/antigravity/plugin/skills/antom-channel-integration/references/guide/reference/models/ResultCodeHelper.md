# ResultCodeHelper

[Model index](README.md) · [SPI index](../spi/README.md)

`com.alipay.iacqintegrationhub.channel.sdk.api.error.ResultCodeHelper`

The SDK facade delegates result-code mapping to the registered platform service.

## Fields (including inherited fields)

| Field | Java type / nested definition | Source | Requirements / format | Business meaning |
| --- | --- | --- | --- | --- |

Java declarations do not establish business requiredness or a default value. Validate the confirmed interface and institution contract.

## Declared methods

Pass a [ResultCodeApi](ResultCodeApi.md) constant for the current SPI. For example, call `ResultCodeHelper.mapping(channelCode, code, message, ResultCodeApi.PAY)`. Each enum overload delegates using the corresponding parameter-center key.

- `Result mapping(String channelCode, String channelResultCode, String channelResultMsg, ResultCodeApi api)` — Map a single institution code for the supplied SPI.
- `Result mapping(String channelCode, String channelResultCode, String secondResultCode, String channelResultMsg, ResultCodeApi api)` — Map the primary and secondary institution codes for the supplied SPI.
- `Result mapping(String channelCode, String channelResultCode, String secondResultCode, String thirdResultCode, String channelResultMsg, ResultCodeApi api)` — Map all three institution code levels for the supplied SPI.

- `void register(ResultCodeService service)` — Manually register a ResultCodeService implementation at application startup when SPI discovery is unavailable.

@param service implementation-supplied ResultCodeService instance; must not be null
- `Result mapping(String channelCode, String channelResultCode, String channelResultMsg, String api)` — Map the channel code, channel result code, result message and API name to a platform result.

@param channelCode channel code
@param channelResultCode channel result code
@param channelResultMsg channel result message
@param api API name
@return mapped internal platform Result
@throws IllegalStateException no ResultCodeService implementation is registered
- `Result mapping(String channelCode, String channelResultCode, String secondResultCode, String channelResultMsg, String api)` — Map the channel code, channel result codes, result message and API name to a platform result.

@param channelCode channel code
@param channelResultCode channel result code
@param secondResultCode second-level result code
@param channelResultMsg channel result message
@param api API name
@return mapped internal platform Result
@throws IllegalStateException no ResultCodeService implementation is registered
- `Result mapping(String channelCode, String channelResultCode, String secondResultCode, String thirdResultCode, String channelResultMsg, String api)` — Map the channel code, channel result codes, result message and API name to a platform result.

@param channelCode channel code
@param channelResultCode channel result code
@param secondResultCode second-level result code
@param thirdResultCode third-level result code
@param channelResultMsg channel result message
@param api API name
@return mapped internal platform Result
@throws IllegalStateException no ResultCodeService implementation is registered

## Artifact reference

See the [bundled SDK 1.5.5 source and artifact baseline](../../12-evidence-and-maintenance.md).
