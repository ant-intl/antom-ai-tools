/* SPDX-License-Identifier: Apache-2.0 */
package com.antom.aci.cli;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.LinkOption;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** A one-time upgrade of the generated SPI-only sources. No automatic overwrite of business logic. */
final class AdapterImplementation {
    private AdapterImplementation() { }

    static Map<String, Object> apply(Path project, Path rules, boolean dryRun) throws Exception {
        Path root = project.toRealPath();
        AdapterSpec spec = ImplementationReference.readInput(root, rules);
        ProjectGenerator generator = new ProjectGenerator();
        Map<String, byte[]> originals = generator.renderSources(spec, true);
        Map<String, byte[]> sources = generator.renderSources(spec, false);
        List<String> additions = new ArrayList<>();
        for (String name : sources.keySet()) {
            check(root, name, originals.get(name));
            if (!originals.containsKey(name)) additions.add(name);
        }
        if (!dryRun) install(root, sources, originals);
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("status", dryRun ? "planned" : "sources-written");
        result.put("project", root.toString());
        result.put("methods", spec.spi);
        result.put("created", additions);
        result.put("replacedStubs", originals.keySet());
        result.put("deliveryVerified", false);
        result.put("next", "Complete institution-specific code and independent scenarios in this project, then run aci package.");
        return result;
    }

    private static void check(Path root, String name, byte[] expected) throws IOException {
        Path file = root.resolve(name).normalize();
        if (!file.startsWith(root)) throw new GenerationException(4, "Invalid generated path");
        ImplementationReference.checkLinks(root, file);
        if (expected == null ? Files.notExists(file, LinkOption.NOFOLLOW_LINKS)
                : Files.isRegularFile(file, LinkOption.NOFOLLOW_LINKS) && Files.size(file) == expected.length
                && Arrays.equals(expected, Files.readAllBytes(file))) return;
        throw new GenerationException(4, "Not an untouched SPI-only project at " + name
                + ". Edit the existing implementation and its tests directly; do not regenerate.");
    }

    private static void install(Path root, Map<String, byte[]> sources, Map<String, byte[]> originals) throws Exception {
        Path stage = Files.createTempDirectory(root, ".aci-implement-");
        List<String> installed = new ArrayList<>();
        List<String> backups = new ArrayList<>();
        boolean recovered = true;
        try {
            for (Map.Entry<String, byte[]> entry : sources.entrySet()) {
                Path file = stage.resolve("new").resolve(entry.getKey());
                Files.createDirectories(file.getParent());
                Files.write(file, entry.getValue());
            }
            for (String name : sources.keySet()) {
                Path file = root.resolve(name);
                check(root, name, originals.get(name));
                Files.createDirectories(file.getParent());
                if (originals.containsKey(name)) {
                    Path saved = stage.resolve("old").resolve(name);
                    Files.createDirectories(saved.getParent());
                    Files.move(file, saved);
                    backups.add(name);
                    if (!Arrays.equals(originals.get(name), Files.readAllBytes(saved))) {
                        throw new GenerationException(4, "Source changed during generation: " + name);
                    }
                }
                Files.move(stage.resolve("new").resolve(name), file);
                installed.add(name);
            }
        } catch (Exception failure) {
            // Never replace a concurrent edit during rollback. Keep any conflicting originals for recovery.
            recovered = false;
            try {
                Collections.reverse(installed);
                for (String name : installed) {
                    check(root, name, sources.get(name));
                    Files.move(root.resolve(name), stage.resolve("new").resolve(name));
                }
                for (String name : backups) {
                    ImplementationReference.checkLinks(root, root.resolve(name));
                    Files.move(stage.resolve("old").resolve(name), root.resolve(name));
                }
                recovered = true;
            } catch (Exception conflict) {
                throw new GenerationException(4, "Project changed during rollback. Recover originals from " + stage);
            }
            throw failure;
        } finally {
            if (recovered) ProjectGenerator.deleteStage(stage);
        }
    }
}
