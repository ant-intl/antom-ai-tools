# JsonUtil

[Model index](README.md) · [SPI index](../spi/README.md)

`com.alipay.iacqintegrationhub.channel.sdk.api.json.JsonUtil`

<p> JSON utility based on Fastjson, providing unified JSON serialization/deserialization empty on caught parsing exceptions. Channel code only needs to import this class, no awareness of underlying JSON library.

## Fields (including inherited fields)

| Field | Java type / nested definition | Source | Requirements / format | Business meaning |
| --- | --- | --- | --- | --- |

Java declarations do not establish business requiredness or a default value. Validate the confirmed interface and institution contract.

## Declared methods

- `String toJson(Object obj)` — Serialize object to JSON string. object to serialize JSON string, null on failure
- `T fromJson(String json, Class<T> clazz)` — Deserialize JSON string to specified type. JSON string target type generic type deserialized object, null on failure
- `Map<String, Object> parseToMap(String json)` — Parse JSON string to Map. JSON string Map, empty Map on failure
- `List<T> parseArray(String json, Class<T> clazz)` — Parse JSON array string to List of specified type. JSON array string element type generic type List, empty List on failure
- `List<Map<String, Object>> parseArrayToMapList(String json)` — Parse JSON array string to List of Maps. JSON array string List of Maps, empty List on failure
- `String putToJsonObject(String json, String key, Object value)`
- `String mergeJsonObjects(Object inherited, Object updates)`
- `Object getByPath(String json, String path)` — <p> Extract value from JSON string via JSONPath. Path examples: "$.data.object.id", "$.charges.data[0].amount". JSON string JSONPath expression extracted value, null on miss or failure
- `String getStringByPath(String json, String path)` — Extract String value from JSON string via JSONPath. JSON string JSONPath expression string value, null on miss or failure
- `long getLongByPath(String json, String path, long defaultValue)` — Extract long value from JSON string via JSONPath. JSON string JSONPath expression default value long value, defaultValue on miss
- `String getString(Map<String, Object> map, String key)` — Safely get String value from Map. data Map key name
- `Map<String, Object> getObject(Map<String, Object> map, String key)` — Safely get nested Map (JSON sub-object) from Map. data Map key name nested Map, null if absent or type mismatch
- `long getLong(Map<String, Object> map, String key, long defaultValue)` — Safely get long value from Map. data Map key name default value long value, defaultValue if absent
- `int getInt(Map<String, Object> map, String key, int defaultValue)` — Safely get int value from Map. data Map key name default value int value, defaultValue if absent
- `boolean getBoolean(Map<String, Object> map, String key, boolean defaultValue)` — Safely get boolean value from Map. data Map key name default value boolean value
- `boolean containsKey(Map<String, Object> map, String key)` — Check if Map contains the specified key. data Map key name whether contains

## Artifact reference

See the [bundled SDK 1.5.5 source and artifact baseline](../../12-evidence-and-maintenance.md).
