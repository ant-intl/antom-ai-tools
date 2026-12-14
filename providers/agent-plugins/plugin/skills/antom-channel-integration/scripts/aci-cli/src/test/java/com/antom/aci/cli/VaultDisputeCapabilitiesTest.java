/* SPDX-License-Identifier: Apache-2.0 */
package com.antom.aci.cli;

import java.io.ByteArrayOutputStream;
import java.lang.reflect.Method;
import java.net.URL;
import java.net.URLClassLoader;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.Arrays;
import java.util.List;
import org.jline.terminal.Terminal;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import static org.junit.jupiter.api.Assertions.*;

/** Test the actual bundled SDK contracts, not fabricated replacement interfaces. */
class VaultDisputeCapabilitiesTest {
    @TempDir Path temporary;
    private static final List<String> ADDED = Arrays.asList("consult", "applyToken", "revoke",
            "notifyVaulting", "notifyDispute");

    @Test
    void addedMethodsMatchTheActualBundledSdkTypesAndDefaultMethods() throws Exception {
        try (URLClassLoader sdk = new URLClassLoader(new URL[]{sdkJar().toUri().toURL()}, getClass().getClassLoader())) {
            for (String name : ADDED) {
                Capability capability = Capability.find(name);
                Class<?> contract = sdk.loadClass(capability.getServiceType());
                Class<?> request = sdk.loadClass(capability.getRequestType());
                Method method = contract.getMethod(name, request);
                assertEquals(capability.getResponseType(), method.getReturnType().getName());
                assertTrue(method.isDefault(), name);
                assertEquals("com.alipay.iacqintegrationhub.channel.sdk.spi.base.BaseChannelRequest", request.getSuperclass().getName());
            }
        }
        assertEquals("com.alipay.iacqintegrationhub.channel.sdk.spi.notify.response.NotifyResponse",
                Capability.NOTIFY_VAULTING.getResponseType());
        assertNotEquals(Capability.NOTIFY_VAULTING.getServiceType(), Capability.NOTIFY_DISPUTE.getServiceType());
    }

    @Test
    void removedDisputeCallsAreNotSelectableAgainstTheCurrentSdk() {
        for (String method : Arrays.asList("acceptDispute", "supplyDefenseDocument", "downloadDisputeEvidence")) {
            assertThrows(GenerationException.class, () -> Capability.find(method), method);
        }
    }

    @Test
    void eachAddedMethodCanBeSelectedIndependentlyWithoutPaymentOrLegacyNotification() throws Exception {
        for (String name : ADDED) {
            AdapterSpec spec = realSpec(name);
            assertEquals(1, SpecValidator.validate(spec).size(), name);
            Path project = temporary.resolve(name).resolve("adapter");
            new ProjectGenerator().generate(spec, temporary, project, false);
            Capability selected = Capability.find(name);
            Path spi = project.resolve("src/main/java/com/example/adapter/spi");
            try (java.util.stream.Stream<Path> services = Files.list(spi)) {
                assertEquals(1, services.count(), name);
            }
            String source = text(spi.resolve(selected.getServiceClass() + ".java"));
            assertTrue(source.contains("implements " + selected.getServiceInterface()));
            assertTrue(source.contains(selected.getResponseName() + " " + name + "(" + selected.getRequestName() + " request)"));
            String customization = Character.toUpperCase(name.charAt(0)) + name.substring(1) + "ApiCustomization.java";
            String protocol = text(spi.resolve("../customize/api").resolve(customization));
            assertTrue(protocol.contains("throw new UnsupportedOperationException(\"Implement " + name + " validation\")"));
            assertTrue(source.contains(selected.isNotification() ? "template.executeNotification(" : "template.execute("));
            assertFalse(Files.exists(spi.resolve("ChannelPaymentService.java")));
            assertFalse(Files.exists(spi.resolve("ChannelNotificationService.java")));
            String scenario = text(project.resolve("src/test/resources/scenarios/" + name + "/success.json"));
            assertTrue(scenario.contains("\"confirmed\": false"));
            assertTrue(scenario.contains("\"http\": {\"calls\": " + (selected.isNotification() ? 0 : 1)));
        }
    }

    @Test
    void partialFamiliesGenerateOnlyChosenOverridesAndExplainTheHostRoutingBoundary() throws Exception {
        AdapterSpec spec = realSpec("consult", "revoke", "notifyVaulting", "notifyDispute");
        Path project = temporary.resolve("selected-only");
        new ProjectGenerator().generate(spec, temporary, project, false);
        String vault = text(project.resolve("src/main/java/com/example/adapter/spi/ChannelVaultService.java"));
        assertTrue(vault.contains("consult(ConsultRequest request)"));
        assertTrue(vault.contains("revoke(RevokeRequest request)"));
        assertFalse(vault.contains("applyToken("));
        assertFalse(Files.exists(project.resolve("src/main/java/com/example/adapter/spi/ChannelDisputeService.java")));
        assertFalse(Files.exists(project.resolve("src/test/resources/scenarios/applyToken")));
        assertTrue(text(project.resolve("README.md")).contains("SDK declarations do not establish host entry availability"));
    }

    @Test
    void wizardOffersIndependentVaultAndDisputeChoices() throws Exception {
        // Existing non-card choices and both security flags are no; select consult and notifyDispute only.
        String answers = "example\r\033[B\r\r\r\r\r\r\r\r\r\r"
                + "\033[B\r\r\r\r\033[B\r\r\r";
        try (Terminal terminal = TerminalMenuTest.terminal(answers, new ByteArrayOutputStream())) {
            AdapterSpec spec = new InteractivePrompts(terminal).read();
            assertEquals(Arrays.asList("pay", "consult", "notifyDispute"), spec.spi);
            assertEquals(3, SpecValidator.validate(spec).size());
        }
    }

    @Test
    void addedMethodsKeepEnabledSecurityHooksExplicitlyUnfinished() throws Exception {
        AdapterSpec spec = realSpec(ADDED.toArray(new String[0]));
        spec.security.clear();
        spec.securityFeatures = new AdapterSpec.SecurityFeatures();
        spec.securityFeatures.signature = true;
        spec.securityFeatures.encryption = true;
        Path project = temporary.resolve("enabled-security");
        new ProjectGenerator().generate(spec, temporary, project, false);
        String security = text(project.resolve("src/main/java/com/example/adapter/customize/security/ChannelSecurityCustomization.java"));
        for (String name : ADDED) {
            Capability capability = Capability.find(name);
            for (String direction : capability.getDirections()) {
                String directionName = Character.toUpperCase(direction.charAt(0)) + direction.substring(1);
                String operation = capability.isNotification() ? "Verify" : "request".equals(direction) ? "Sign" : "Verify";
                String hook = capability.getTitle() + directionName + operation;
                assertTrue(security.contains("throw new UnsupportedOperationException(\"Complete " + hook), hook);
            }
        }
    }

    private AdapterSpec realSpec(String... methods) {
        AdapterSpec spec = GeneratorTest.spec(methods);
        spec.sdkJar = sdkJar().toString();
        spec.sdkPom = sdkJar().resolveSibling("common-sdk-1.5.5.pom").toString();
        return spec;
    }

    private Path sdkJar() {
        return Paths.get(System.getProperty("basedir", ".")).toAbsolutePath().resolve("sdk/common-sdk-1.5.5.jar");
    }

    private static String text(Path file) throws Exception {
        return new String(Files.readAllBytes(file), StandardCharsets.UTF_8);
    }
}
