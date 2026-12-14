/* SPDX-License-Identifier: Apache-2.0 */
package [=packageName].support;

import com.alibaba.fastjson.JSON;
import com.alibaba.fastjson.JSONException;
import com.alibaba.fastjson.JSONObject;
import com.alibaba.fastjson.parser.Feature;

import java.math.BigDecimal;
import java.util.List;

/** Applies JSON field mappings without deserializing institution data into arbitrary Java types. */
public final class FieldMappings {
    private static final String DECIMAL = "-?(0|[1-9][0-9]*)(\\.[0-9]+)?([eE][+-]?[0-9]+)?";

    private FieldMappings() { }

    public static JSONObject parse(String body) {
        JSONObject json;
        try {
            // Treat special keys as data and never let an institution payload select Java classes.
            json = JSON.parseObject(body, Feature.DisableSpecialKeyDetect, Feature.UseBigDecimal);
        } catch (JSONException | ClassCastException failure) {
            throw new ChannelIntegrationException("Institution response must contain a JSON object");
        }
        if (json == null) throw new ChannelIntegrationException("Institution response must contain a JSON object");
        return json;
    }

    public static void writeInstitution(JSONObject object, String path, Object value) {
        if (value == null) return;
        String[] fields = path.split("\\.");
        JSONObject current = object;
        for (int index = 0; index < fields.length - 1; index++) {
            String field = fields[index];
            JSONObject child = (JSONObject) current.get(field);
            if (child == null) {
                child = new JSONObject(true);
                current.put(field, child);
            }
            current = child;
        }
        current.put(fields[fields.length - 1], value);
    }

    private static Object readInstitution(JSONObject object, String path, String fieldPath) {
        Object current = object;
        for (String field : path.split("\\.")) {
            if (current == null) return null;
            if (!(current instanceof JSONObject)) throw invalid(fieldPath, "expected a JSON object");
            current = ((JSONObject) current).get(field);
        }
        return current;
    }

    public static boolean hasAisArray(List<?> values, boolean required, String path) {
        if (values == null) missing(required, path);
        return values != null;
    }

    public static void requireAisElement(Object element, String path) {
        if (element == null) throw invalid(path, "expected an AIS object");
    }

    public static List<?> readInstitutionArray(JSONObject object, String path, boolean required) {
        Object value = readInstitution(object, path, path);
        if (value == null) {
            missing(required, path);
            return null;
        }
        if (!(value instanceof List)) throw invalid(path, "expected a JSON array");
        return (List<?>) value;
    }

    public static JSONObject requireInstitutionElement(Object element, String path) {
        if (!(element instanceof JSONObject)) throw invalid(path, "expected a JSON object");
        return (JSONObject) element;
    }

    public static Object toInstitution(Object value, String type, boolean required, String sourcePath) {
        if (value == null) return missing(required, sourcePath);
        switch (type) {
            case "string": return value.toString();
            case "integer": return integer(value, sourcePath);
            case "number": return decimal(value, sourcePath);
            case "boolean": return bool(value, sourcePath);
            default: throw invalid(sourcePath, "unsupported field type");
        }
    }

    public static Object toAis(JSONObject object, String path, String type, boolean required, String aisType) {
        return toAis(object, path, type, required, aisType, path);
    }

    public static Object toAis(JSONObject object, String relativePath, String type, boolean required, String aisType, String path) {
        Object value = readInstitution(object, relativePath, path);
        if (value == null) return missing(required, path);
        switch (type) {
            case "string":
                if (!(value instanceof String)) throw invalid(path, "expected a JSON string");
                break;
            case "boolean":
                if (!(value instanceof Boolean)) throw invalid(path, "expected a JSON boolean");
                break;
            case "integer":
                if (!(value instanceof Number)) throw invalid(path, "expected a JSON integer");
                value = integer(value, path);
                break;
            case "number":
                if (!(value instanceof Number)) throw invalid(path, "expected a JSON number");
                value = decimal(value, path);
                break;
            default: throw invalid(path, "unsupported field type");
        }
        switch (aisType) {
            case "String": return value.toString();
            case "Boolean": return bool(value, path);
            case "Integer":
                try { return decimal(value, path).intValueExact(); }
                catch (ArithmeticException failure) { throw invalid(path, "integer out of range or fractional"); }
            case "Long":
                try { return decimal(value, path).longValueExact(); }
                catch (ArithmeticException failure) { throw invalid(path, "long integer out of range or fractional"); }
            default: throw invalid(path, "unsupported AIS field type");
        }
    }

    private static Object missing(boolean required, String path) {
        if (required) throw invalid(path, "required value is missing");
        return null;
    }

    private static Object integer(Object value, String path) {
        try { return decimal(value, path).toBigIntegerExact(); }
        catch (ArithmeticException failure) { throw invalid(path, "expected an integer without fractional digits"); }
    }

    private static BigDecimal decimal(Object value, String path) {
        if (!(value instanceof Number) && !(value instanceof String)) throw invalid(path, "expected a decimal number");
        String literal = value.toString();
        if (literal.length() > 128 || !literal.matches(DECIMAL)) throw invalid(path, "invalid decimal format");
        BigDecimal result;
        try { result = new BigDecimal(literal); }
        catch (NumberFormatException failure) { throw invalid(path, "invalid decimal format"); }
        if (Math.abs((long) result.scale()) > 128) throw invalid(path, "decimal scale out of range");
        return result;
    }

    private static Boolean bool(Object value, String path) {
        if (value instanceof Boolean) return (Boolean) value;
        if ("true".equals(value)) return true;
        if ("false".equals(value)) return false;
        throw invalid(path, "expected true or false");
    }

    private static ChannelIntegrationException invalid(String path, String reason) {
        return new ChannelIntegrationException("Invalid mapped field " + path + ": " + reason);
    }
}
