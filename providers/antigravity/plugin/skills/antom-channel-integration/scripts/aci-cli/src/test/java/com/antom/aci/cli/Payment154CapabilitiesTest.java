/* SPDX-License-Identifier: Apache-2.0 */
package com.antom.aci.cli;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.io.ByteArrayOutputStream;
import java.util.Arrays;
import java.util.Map;
import org.jline.terminal.Terminal;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import static org.junit.jupiter.api.Assertions.*;

/** Verify card, non-card and mixed payment scopes in generated adapters. */
class Payment154CapabilitiesTest {
    @TempDir Path temporary;

    @Test
    void standalonePaymentMethodsGenerateOnlySelectedCapabilities() throws Exception {
        for (boolean spiOnly : Arrays.asList(false, true)) {
            checkGeneratedPaymentMethods(spiOnly);
        }
    }

    private void checkGeneratedPaymentMethods(boolean spiOnly) throws Exception {
        for (String method : Arrays.asList("initPayment", "authorize", "authenticateAuthorize", "pay")) {
            AdapterSpec spec = realSpec(method);
            Path output = temporary.resolve(spiOnly ? "minimal" : "full").resolve(method).resolve("adapter");
            Map<String, Object> result = new ProjectGenerator().generate(spec, temporary, output, false, spiOnly);
            assertEquals(Arrays.asList(method), result.get("methods"));
            String service = new String(Files.readAllBytes(output
                    .resolve("src/main/java/com/example/adapter/spi/ChannelPaymentService.java")), StandardCharsets.UTF_8);
            Capability capability = Capability.find(method);
            assertTrue(service.contains(capability.getResponseName() + " " + method + "(" + capability.getRequestName() + " request)"));
            assertEquals("pay".equals(method), service.contains("PayResponse pay("));
            assertEquals("pay".equals(method), service.contains("payment.request.PayRequest;"));
            if (!spiOnly) {
                assertTrue(service.contains("ChannelOperation." + capability.getOperation() + ", request,"));
            }
        }
    }

    @Test
    void standalonePaymentMethodsDoNotInheritTheLegacyThreeDsPair() {
        for (String method : Arrays.asList("initPayment", "authorize", "capture", "cancel", "inquiryPayment")) {
            for (String threeDS : Arrays.asList("none", "one", "two")) {
                AdapterSpec standalone = realSpec(method);
                standalone.threeDS = threeDS;
                assertEquals(Arrays.asList(Capability.find(method)), SpecValidator.validate(standalone));
            }
            AdapterSpec nonCard = realSpec(method);
            nonCard.paymentType = "non-card";
            assertEquals(1, SpecValidator.validate(nonCard).size());
        }
        AdapterSpec nonCardNotification = realSpec("notifyPayment", "notifyCapture");
        nonCardNotification.paymentType = "non-card";
        assertEquals(2, SpecValidator.validate(nonCardNotification).size());
    }

    @Test
    void twoStageCardAuthorizationAndLegacyExplicitPayAreBothSupported() {
        AdapterSpec staged = realSpec("initPayment", "authenticateAuthorize");
        staged.threeDS = "two";
        assertEquals(2, SpecValidator.validate(staged).size());
        AdapterSpec legacy = realSpec("pay", "authenticateAuthorize");
        legacy.threeDS = "two";
        assertEquals(2, SpecValidator.validate(legacy).size());
    }

    @Test
    void wizardCanSelectEachNewPaymentEntryWithoutSelectingUnifiedPay() throws Exception {
        for (String method : Arrays.asList("initPayment", "authorize", "authenticateAuthorize", "capture")) {
            String answers = answers("card", "none", method);
            try (Terminal terminal = TerminalMenuTest.terminal(answers, new ByteArrayOutputStream())) {
                AdapterSpec spec = new InteractivePrompts(terminal).read();
                assertEquals(Arrays.asList(method), spec.spi);
                assertEquals(1, SpecValidator.validate(spec).size());
            }
        }
    }

    @Test
    void wizardNeverAddsIndependentAuthorizationImplicitly() throws Exception {
        for (String method : Arrays.asList("initPayment", "authorize")) {
            try (Terminal terminal = TerminalMenuTest.terminal(answers("card", "two", method), new ByteArrayOutputStream())) {
                AdapterSpec spec = new InteractivePrompts(terminal).read();
                assertEquals(Arrays.asList(method), spec.spi);
                assertEquals(1, SpecValidator.validate(spec).size());
            }
        }
    }

    @Test
    void nonCardWizardKeepsIndependentSdkMethodsSelectable() throws Exception {
        try (Terminal terminal = TerminalMenuTest.terminal(
                answers("non-card", "none", "pay", "refund", "inquiryRefund"), new ByteArrayOutputStream())) {
            AdapterSpec spec = new InteractivePrompts(terminal).read();
            assertEquals(Arrays.asList("pay", "refund", "inquiryRefund"), spec.spi);
            assertEquals(3, SpecValidator.validate(spec).size());
        }
    }

    @Test
    void cardWizardOffersFundsAuthorizationAndKeepsApmVaultSeparate() throws Exception {
        ByteArrayOutputStream transcript = new ByteArrayOutputStream();
        try (Terminal terminal = TerminalMenuTest.terminal(answers("card", "none", "authorize"), transcript)) {
            assertEquals(Arrays.asList("authorize"), new InteractivePrompts(terminal).read().spi);
        }
        assertTrue(transcript.toString("UTF-8").contains("Authorize card funds from 2D"));
        assertFalse(transcript.toString("UTF-8").contains("APM asset binding"));
        for (String method : Arrays.asList("consult", "applyToken", "revoke", "notifyVaulting")) {
            assertThrows(GenerationException.class, () -> SpecValidator.validate(realSpec(method)));
        }
    }

    @Test
    void mixedWizardOffersCardAndNonCardMethodsTogether() throws Exception {
        String[] methods = {"initPayment", "pay", "inquiryPayment", "notifyPayment", "notifyOnlineBankPayment", "consult"};
        try (Terminal terminal = TerminalMenuTest.terminal(answers("mixed", "two", methods), new ByteArrayOutputStream())) {
            AdapterSpec spec = new InteractivePrompts(terminal).read();
            assertEquals("mixed", spec.paymentType);
            assertEquals("two", spec.threeDS);
            assertEquals(Arrays.asList(methods), spec.spi);
            assertEquals(methods.length, SpecValidator.validate(spec).size());
        }
    }

    @Test
    void mixedGenerationPersistsOneAdapterWithBothPaymentFamilies() throws Exception {
        String[] methods = {"pay", "initPayment", "inquiryPayment", "notifyPayment", "notifyOnlineBankPayment", "consult"};
        for (boolean spiOnly : Arrays.asList(false, true)) {
            AdapterSpec spec = realSpec(methods);
            spec.paymentType = "mixed";
            spec.threeDS = "two";
            spec.unifiedNotifications = Arrays.asList("notifyPayment", "notifyOnlineBankPayment");
            Path output = temporary.resolve(spiOnly ? "minimal" : "full").resolve("adapter");
            Map<String, Object> result = new ProjectGenerator().generate(spec, temporary, output, false, spiOnly);
            assertEquals(Arrays.asList(methods), result.get("methods"));
            AdapterSpec saved = JsonFiles.read(output.resolve("adapter-spec.json"));
            assertEquals("mixed", saved.paymentType);
            assertEquals(Arrays.asList(methods), saved.spi);
            assertEquals(methods.length, SpecValidator.validate(saved).size());
            Path java = output.resolve("src/main/java/com/example/adapter");
            assertTrue(Files.isRegularFile(java.resolve("spi/ChannelUnifiedNotificationHandler.java")));
            assertEquals(!spiOnly, Files.isRegularFile(java.resolve("customize/api/InquiryPaymentApiCustomization.java")));
        }
    }

    private String answers(String paymentType, String threeDS, String... methods) {
        java.util.List<String> selected = Arrays.asList(methods);
        StringBuilder answers = new StringBuilder("example\r");
        int index = Arrays.asList("card", "non-card", "mixed").indexOf(paymentType);
        for (int i = 0; i < index; i++) answers.append("\033[B");
        answers.append("\r");
        boolean card = !"non-card".equals(paymentType);
        boolean nonCard = !"card".equals(paymentType);
        if (card) {
            if ("two".equals(threeDS)) answers.append("\033[B");
            if ("none".equals(threeDS)) answers.append("\033[B\033[B");
            answers.append("\r");
            for (String method : Arrays.asList("initPayment", "authorize", "authenticateAuthorize")) {
                answers.append(selected.contains(method) ? "\033[B\r" : "\r");
            }
        }
        if (nonCard) {
            answers.append(selected.contains("pay") ? "\r" : "\033[B\r");
        }
        for (String method : Arrays.asList("inquiryPayment", "cancel", "capture", "refund")) {
            if (card || !"capture".equals(method)) answers.append(selected.contains(method) ? "\033[B\r" : "\r");
        }
        if (selected.contains("refund")) {
            answers.append(selected.contains("inquiryRefund") ? "\033[B\r" : "\r");
        }
        java.util.List<String> notifications = new java.util.ArrayList<>();
        if (card) notifications.addAll(Arrays.asList("notifyPayment", "notifyCapture"));
        if (nonCard) notifications.add("notifyOnlineBankPayment");
        notifications.addAll(Arrays.asList("notifyRefund", "notifyCancel"));
        for (String method : notifications) {
            answers.append(selected.contains(method) ? "\033[B\r" : "\r");
        }
        answers.append("\r\r"); // Signature and encryption are not selected.
        if (nonCard) {
            for (String method : Arrays.asList("consult", "applyToken", "revoke", "notifyVaulting")) {
                answers.append(selected.contains(method) ? "\033[B\r" : "\r");
            }
        }
        answers.append(selected.contains("notifyDispute") ? "\033[B\r" : "\r");
        return answers.toString();
    }

    private AdapterSpec realSpec(String... methods) {
        AdapterSpec spec = GeneratorTest.spec(methods);
        spec.paymentType = "card";
        Path sdk = Paths.get(System.getProperty("basedir", ".")).toAbsolutePath().resolve("sdk");
        spec.sdkJar = sdk.resolve("common-sdk-1.5.5.jar").toString();
        spec.sdkPom = sdk.resolve("common-sdk-1.5.5.pom").toString();
        return spec;
    }
}
