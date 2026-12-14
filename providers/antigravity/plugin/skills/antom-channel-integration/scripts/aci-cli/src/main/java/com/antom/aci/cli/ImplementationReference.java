/* SPDX-License-Identifier: Apache-2.0 */
package com.antom.aci.cli;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.nio.file.Files;
import java.nio.file.LinkOption;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.Iterator;
import java.util.Map;
import java.util.UUID;

/** Reuse the normal generator. The only writable tree is a fresh project-local build directory. */
final class ImplementationReference {
    private ImplementationReference() { }

    static Map<String, Object> prepare(Path project, Path rules, boolean dryRun) throws Exception {
        Path root = project.toRealPath();
        AdapterSpec input = readInput(root, rules);
        Path output = root.resolve("target/aci-reference").resolve(UUID.randomUUID().toString()).resolve("adapter");
        checkLinks(root, output);
        Map<String, Object> result = new ProjectGenerator().generate(input, root, output, dryRun);
        result.put("referenceOnly", true);
        return result;
    }

    static AdapterSpec readInput(Path root, Path rules) throws Exception {
        ObjectNode spec = object(root.resolve("adapter-spec.json"));
        JsonNode lock = object(root.resolve("generation-lock.json"));
        if (rules != null) {
            JsonNode overlay = object(rules);
            if (overlay.size() == 0) throw new GenerationException(2, "Empty implementation rules");
            Iterator<String> keys = overlay.fieldNames();
            while (keys.hasNext()) {
                String key = keys.next();
                if (!("fieldMappings".equals(key) || "security".equals(key))) {
                    throw new GenerationException(2, "Only fieldMappings and security are accepted");
                }
                mergeDirections(spec, key, overlay.get(key));
            }
        }
        AdapterSpec input = JsonFiles.MAPPER.treeToValue(spec, AdapterSpec.class);
        // Never follow SDK paths supplied by a manifest. Require the generated local copies and
        // the installed generator to agree, including same-version SDK rebuilds.
        input.sdkJar = null;
        input.sdkPom = null;
        SdkDefaults.apply(input);
        Path sdk = root.resolve("lib/repository/" + SdkBundle.COORDINATE_PATH);
        checkSdk(root, sdk, Paths.get(input.sdkJar), lock.path("sdkSha256").asText());
        checkSdk(root, sdk, Paths.get(input.sdkPom), lock.path("sdkPomSha256").asText());
        return input;
    }

    private static void checkSdk(Path root, Path sdk, Path bundled, String expected) throws Exception {
        Path local = sdk.resolve(bundled.getFileName());
        checkLinks(root, local);
        if (!Files.isRegularFile(local) || !expected.equals(SdkBundle.hash(local, "SHA-256"))
                || !expected.equals(SdkBundle.hash(bundled, "SHA-256"))) {
            throw new GenerationException(3, "Project SDK, lock and installed SDK differ. Inspect the target SDK before adapting.");
        }
    }

    static void checkLinks(Path root, Path path) {
        for (Path p = path; !root.equals(p); p = p.getParent()) {
            if (Files.isSymbolicLink(p)) throw new GenerationException(4, "Project path traverses a symbolic link");
        }
    }

    private static ObjectNode object(Path file) throws Exception {
        if (!Files.isRegularFile(file, LinkOption.NOFOLLOW_LINKS) || Files.size(file) > 1024 * 1024) {
            throw new GenerationException(2, "Expected a regular JSON file up to 1 MiB");
        }
        JsonNode node = JsonFiles.MAPPER.readTree(file.toFile());
        if (node == null || !node.isObject()) throw new GenerationException(2, "Expected a JSON object");
        return (ObjectNode) node;
    }

    /** Replace only explicitly supplied direction arrays. Preserve every other SPI and direction. */
    private static void mergeDirections(ObjectNode spec, String key, JsonNode patch) {
        if (!patch.isObject() || patch.size() == 0) throw new GenerationException(2, "Expected rules by SPI");
        ObjectNode methods = spec.withObjectProperty(key);
        patch.fields().forEachRemaining(entry -> {
            JsonNode directions = entry.getValue();
            if (!directions.isObject() || directions.size() == 0) throw new GenerationException(2, "Expected message directions");
            directions.fields().forEachRemaining(direction -> {
                if (!direction.getValue().isArray()) throw new GenerationException(2, "Expected a direction array");
                methods.withObjectProperty(entry.getKey()).set(direction.getKey(), direction.getValue());
            });
        });
    }
}
