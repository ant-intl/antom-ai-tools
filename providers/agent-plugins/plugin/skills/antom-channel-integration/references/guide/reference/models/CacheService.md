# CacheService

[Model index](README.md) · [SPI index](../spi/README.md)

`com.alipay.iacqintegrationhub.channel.sdk.api.cache.CacheService`

<p> Reserved cache contract; runtime availability requires an explicitly supplied implementation.

## Fields (including inherited fields)

| Field | Java type / nested definition | Source | Requirements / format | Business meaning |
| --- | --- | --- | --- | --- |

Java declarations do not establish business requiredness or a default value. Validate the confirmed interface and institution contract.

## Declared methods

- `String get(String key)` — Get a cached value by key. cache key cached value, or null if not found
- `void put(String key, String value, int ttlSeconds)` — Put a value into cache with TTL. cache key cache value time-to-live in seconds
- `boolean remove(String key)` — Remove a cached value by key. cache key true if the key was removed
- `boolean exists(String key)` — Check if a key exists in cache. cache key true if exists

## Artifact reference

See the [bundled SDK 1.5.5 source and artifact baseline](../../12-evidence-and-maintenance.md).
