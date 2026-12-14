/* SPDX-License-Identifier: Apache-2.0 */
package com.antom.aci.cli;

import com.fasterxml.jackson.databind.JsonNode;
import java.io.IOException;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

/** Resolves confirmed mappings against bounded paths and the bundled SDK field inventory. */
final class MappingPlan {
    private static final Set<String> INSTITUTION_TYPES = new HashSet<>(Arrays.asList("string", "integer", "number", "boolean"));
    private static final Set<String> RESERVED_SEGMENTS = new HashSet<>(Arrays.asList("class", "constructor", "prototype", "__proto__"));

    private MappingPlan() { }

    static Map<String, Object> create(AdapterSpec spec, List<Capability> capabilities) {
        require(spec.fieldMappings != null, "fieldMappings must be an object");
        Map<String, Object> renderPlans = new LinkedHashMap<>();
        if (spec.fieldMappings.isEmpty()) return renderPlans;
        require(new HashSet<>(spec.spi).containsAll(spec.fieldMappings.keySet()),
                "fieldMappings must reference selected SPI methods");
        JsonNode models = loadModels();
        for (Capability capability : capabilities) {
            String method = capability.getMethod();
            if (!spec.fieldMappings.containsKey(method)) continue;
            AdapterSpec.SpiFieldMappings mappings = spec.fieldMappings.get(method);
            require(mappings != null && mappings.request != null && mappings.response != null,
                    method + " field mappings must contain valid request and response lists");
            require(!capability.isNotification() || mappings.request.isEmpty(), method + " only accepts response mappings");
            if (mappings.request.isEmpty() && mappings.response.isEmpty()) continue;
            Map<String, Object> plan = new LinkedHashMap<>();
            plan.put("request", compileDirection(models, capability.getRequestName(), method, mappings.request, false));
            plan.put("response", compileDirection(models, capability.getResponseName(), method, mappings.response, true));
            renderPlans.put(method, plan);
        }
        return renderPlans;
    }

    private static Map<String, Object> compileDirection(JsonNode models, String root, String method,
                                                         List<AdapterSpec.FieldMapping> rows, boolean inbound) {
        require(rows.size() <= 64, method + " accepts at most 64 mappings per direction");
        Set<String> destinations = new HashSet<>();
        Map<String, String> institutionTypes = new LinkedHashMap<>();
        Map<String, String> institutionLists = new LinkedHashMap<>();
        Map<String, ArrayPlan> aisLists = new LinkedHashMap<>();
        List<Map<String, Object>> scalars = new ArrayList<>();
        for (AdapterSpec.FieldMapping row : rows) {
            require(row != null && row.required != null && INSTITUTION_TYPES.contains(row.type),
                    method + " field mapping requires a supported type and a required boolean");
            FieldPath aisPath = fieldPath(row.aisField, "[A-Za-z_][A-Za-z0-9_]*", method + " AIS field");
            FieldPath institutionPath = fieldPath(row.institutionField, "[A-Za-z_][A-Za-z0-9_-]*", method + " institution field");
            require(aisPath.isElementField() == institutionPath.isElementField(),
                    method + " array field mappings require an object-list child on both sides");
            String target = inbound ? row.aisField : row.institutionField;
            require(destinations.add(target), method + " has a duplicate target mapping: " + target);
            validateInstitutionShape(institutionTypes, institutionPath, row.type, method);
            if (!aisPath.isElementField()) {
                scalars.add(compileScalar(models, root, method, row, aisPath.parts, row.institutionField,
                        inbound ? "mapped" : "request"));
                continue;
            }
            String aisList = aisPath.listPath();
            String institutionList = institutionPath.listPath();
            String previousAis = institutionLists.putIfAbsent(institutionList, aisList);
            require(previousAis == null || previousAis.equals(aisList), method + " institution array is paired with multiple AIS arrays: " + institutionList);
            ArrayPlan array = aisLists.computeIfAbsent(aisList,
                    key -> compileArray(models, root, method, aisPath, institutionList, inbound));
            require(array.institutionList.equals(institutionList), method + " AIS array is paired with multiple institution arrays: " + aisList);
            array.required |= row.required;
            array.rows.add(compileScalar(models, array.elementModel, method, row, aisPath.elementFields(),
                    institutionPath.elementPath(), inbound ? "mappedElement" : "sourceElement"));
        }
        List<Map<String, Object>> arrays = new ArrayList<>();
        for (ArrayPlan array : aisLists.values()) arrays.add(array.model());
        Map<String, Object> compiled = new LinkedHashMap<>();
        compiled.put("hasMappings", !rows.isEmpty());
        compiled.put("scalars", scalars);
        compiled.put("arrays", arrays);
        return compiled;
    }

    private static void validateInstitutionShape(Map<String, String> types, FieldPath path, String leafType, String method) {
        String prefix = "";
        for (int i = 0; i < path.parts.length; i++) {
            prefix += path.parts[i];
            String type = i == path.arrayIndex ? "array" : i == path.parts.length - 1 ? leafType : "object";
            String previous = types.putIfAbsent(prefix, type);
            require(previous == null || previous.equals(type), method + " institution field has conflicting shapes: " + prefix);
            prefix += i == path.arrayIndex ? "[]." : ".";
        }
    }

    private static final class ObjectPath {
        String type;
        String getter;
        final List<Map<String, String>> parents = new ArrayList<>();

        ObjectPath(String type, String getter) {
            this.type = type;
            this.getter = getter;
        }
    }

    private static ObjectPath resolveParents(JsonNode models, String root, String expression, String[] path,
                                             int parentCount, String method, String aisField) {
        ObjectPath resolved = new ObjectPath(root, expression);
        for (int i = 0; i < parentCount; i++) {
            String property = capitalized(path[i]);
            String type = fieldType(models, resolved.type, path[i]);
            require(models.has(type), method + " does not support AIS field: " + aisField);
            Map<String, String> intermediate = new LinkedHashMap<>();
            intermediate.put("getter", resolved.getter + ".get" + property + "()");
            intermediate.put("setter", resolved.getter + ".set" + property);
            intermediate.put("className", models.path(type).path("class").asText());
            resolved.parents.add(intermediate);
            resolved.getter = intermediate.get("getter");
            resolved.type = type;
        }
        return resolved;
    }

    private static final class ArrayPlan {
        final String institutionList;
        final String elementModel;
        final List<Map<String, Object>> rows = new ArrayList<>();
        final Map<String, Object> templateModel = new LinkedHashMap<>();
        boolean required;

        ArrayPlan(String institutionList, String elementModel) {
            this.institutionList = institutionList;
            this.elementModel = elementModel;
        }

        Map<String, Object> model() {
            templateModel.put("rows", rows);
            templateModel.put("required", required);
            return templateModel;
        }
    }

    private static ArrayPlan compileArray(JsonNode models, String root, String method, FieldPath aisPath,
                                          String institutionList, boolean inbound) {
        String listPath = aisPath.listPath();
        ObjectPath resolved = resolveParents(models, root, inbound ? "mapped" : "request", aisPath.parts,
                aisPath.arrayIndex, method, listPath);
        String name = aisPath.parts[aisPath.arrayIndex];
        String type = fieldType(models, resolved.type, name);
        require(type.startsWith("List<") && type.endsWith(">"), method + " does not support AIS object list: " + listPath);
        String elementModel = type.substring(5, type.length() - 1);
        require(models.has(elementModel), method + " does not support AIS object list: " + listPath);
        ArrayPlan array = new ArrayPlan(institutionList, elementModel);
        array.templateModel.put("aisPath", listPath);
        array.templateModel.put("institutionPath", institutionList);
        array.templateModel.put("elementClass", models.path(elementModel).path("class").asText());
        array.templateModel.put("parents", resolved.parents);
        array.templateModel.put("getter", resolved.getter + ".get" + capitalized(name) + "()");
        array.templateModel.put("setter", resolved.getter + ".set" + capitalized(name));
        return array;
    }

    private static Map<String, Object> compileScalar(JsonNode models, String root, String method,
                                                     AdapterSpec.FieldMapping row, String[] path, String institutionPath,
                                                     String expression) {
        ObjectPath resolved = resolveParents(models, root, expression, path, path.length - 1, method, row.aisField);
        String leaf = path[path.length - 1];
        String type = fieldType(models, resolved.type, leaf);
        String javaType = boxedType(type);
        require(javaType != null, method + " does not support AIS field: " + row.aisField);
        require(!"Boolean".equals(javaType) || Arrays.asList("string", "boolean").contains(row.type),
                method + " cannot map an AIS boolean to institution numbers: " + row.aisField);
        require("Boolean".equals(javaType) || "String".equals(javaType) || !"boolean".equals(row.type),
                method + " cannot map an AIS integer to an institution boolean: " + row.aisField);
        String property = capitalized(leaf);
        Map<String, Object> plan = new LinkedHashMap<>();
        plan.put("aisField", String.join(".", path));
        plan.put("institutionField", institutionPath);
        plan.put("type", row.type);
        plan.put("required", row.required);
        plan.put("parents", resolved.parents);
        plan.put("getter", resolved.getter + ("boolean".equals(type) ? ".is" : ".get") + property + "()");
        plan.put("setter", resolved.getter + ".set" + property);
        plan.put("javaType", javaType);
        return plan;
    }

    private static String capitalized(String field) {
        return Character.toUpperCase(field.charAt(0)) + field.substring(1);
    }

    private static String fieldType(JsonNode models, String name, String field) {
        return models.path(name).path("fields").path(field).asText();
    }

    private static String boxedType(String type) {
        switch (type) {
            case "String": return "String";
            case "int":
            case "Integer": return "Integer";
            case "long":
            case "Long": return "Long";
            case "boolean":
            case "Boolean": return "Boolean";
            default: return null;
        }
    }

    private static final class FieldPath {
        final String[] parts;
        final int arrayIndex;

        FieldPath(String[] parts, int arrayIndex) {
            this.parts = parts;
            this.arrayIndex = arrayIndex;
        }

        boolean isElementField() { return arrayIndex >= 0; }

        String listPath() { return String.join(".", Arrays.copyOfRange(parts, 0, arrayIndex + 1)); }

        String[] elementFields() { return Arrays.copyOfRange(parts, arrayIndex + 1, parts.length); }

        String elementPath() { return String.join(".", elementFields()); }
    }

    private static FieldPath fieldPath(String path, String pattern, String label) {
        require(path != null && !path.isEmpty() && path.length() <= 140, label + " must be a path of at most 140 characters");
        String[] values = path.split("\\.", -1);
        int arrayIndex = -1;
        for (int i = 0; i < values.length; i++) {
            String value = values[i];
            if (value.endsWith("[]")) {
                require(arrayIndex < 0 && i < values.length - 1, label + " accepts one object-list scope with a child field");
                arrayIndex = i;
                value = value.substring(0, value.length() - 2);
                values[i] = value;
            }
            require(value.matches(pattern) && !RESERVED_SEGMENTS.contains(value.toLowerCase(Locale.ROOT)),
                    label + " contains an invalid segment");
        }
        require(values.length + (arrayIndex >= 0 ? 1 : 0) <= 6, label + " must be at most six segments");
        return new FieldPath(values, arrayIndex);
    }

    private static JsonNode loadModels() {
        try (InputStream input = MappingPlan.class.getResourceAsStream("/mapping-sdk-fields.json")) {
            if (input == null) throw new IllegalStateException("Missing bundled SDK mapping field inventory");
            return JsonFiles.MAPPER.readTree(input);
        } catch (IOException failure) {
            throw new IllegalStateException("Invalid bundled SDK mapping field inventory", failure);
        }
    }

    private static void require(boolean condition, String message) {
        if (!condition) throw new GenerationException(2, message);
    }
}
