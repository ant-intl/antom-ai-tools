/* SPDX-License-Identifier: Apache-2.0 */
package com.antom.aci.cli;

import java.io.IOException;
import java.io.PrintWriter;
import org.jline.reader.EndOfFileException;
import org.jline.reader.LineReader;
import org.jline.reader.LineReaderBuilder;
import org.jline.reader.Reference;
import org.jline.reader.UserInterruptException;
import org.jline.terminal.Terminal;

/** Human prompts collect project capabilities and two security feature choices. */
final class InteractivePrompts {
    private final LineReader input;
    private final PrintWriter output;
    private final TerminalMenu menu;

    InteractivePrompts(Terminal terminal) {
        input = LineReaderBuilder.builder().terminal(terminal)
                .option(LineReader.Option.DISABLE_EVENT_EXPANSION, true).build();
        // SEND_BREAK only clears a line in this JLine release; cancellation must end the wizard.
        input.getWidgets().put("aci-cancel", () -> { throw new UserInterruptException(""); });
        input.getKeyMaps().get(LineReader.MAIN).bind(new Reference("aci-cancel"), "\003");
        output = terminal.writer();
        menu = new TerminalMenu(terminal);
    }

    AdapterSpec read() throws IOException {
        AdapterSpec spec = new AdapterSpec();
        String institutionCode;
        while (true) {
            institutionCode = ask("Company/institution code", null);
            try {
                ProjectIdentity.derive(spec, institutionCode);
                break;
            } catch (GenerationException failure) {
                output.println(failure.getMessage());
            }
        }
        spec.paymentType = choose("Payment type", "card", "non-card", "mixed");
        boolean card = !"non-card".equals(spec.paymentType);
        boolean nonCard = !"card".equals(spec.paymentType);
        if (card) {
            spec.threeDS = choose("3DS calls", "one", "two", "none");
            select(spec, "initPayment", "Initialize card 3DS identity verification (initPayment)?");
            select(spec, "authorize", "Authorize card funds from 2D, including a possible 3DS step-up (authorize)?");
            select(spec, "authenticateAuthorize", "Authorize funds after successful 3DS (authenticateAuthorize)?");
        }
        if (nonCard && "y".equals(choose("Create non-card payment orders (pay)?", "y", "n"))) {
            spec.spi.add("pay");
        }
        select(spec, "inquiryPayment", "Query redirect payment, card authorization, capture or cancellation?");
        select(spec, "cancel", "Implement cancellation?");
        if (card) {
            select(spec, "capture", "Implement capture?");
        }
        if (select(spec, "refund", "Implement refund transaction?")) {
            select(spec, "inquiryRefund", "Implement refund inquiry?");
        }
        if (card) {
            select(spec, "notifyPayment", "Implement final card authorization notification?");
            select(spec, "notifyCapture", "Implement capture notification?");
        }
        if (nonCard) {
            select(spec, "notifyOnlineBankPayment", "Implement non-card redirect payment result notification?");
        }
        select(spec, "notifyRefund", "Implement refund notification?");
        select(spec, "notifyCancel", "Implement cancellation notification?");
        spec.securityFeatures = new AdapterSpec.SecurityFeatures();
        spec.securityFeatures.signature = "y".equals(choose("Need signing and verification?", "n", "y"));
        spec.securityFeatures.encryption = "y".equals(choose("Need encryption and decryption?", "n", "y"));
        if (nonCard) {
            select(spec, "consult", "Implement APM asset binding consultation?");
            select(spec, "applyToken", "Implement APM asset binding token application?");
            select(spec, "revoke", "Implement APM asset binding revocation?");
            select(spec, "notifyVaulting", "Implement APM asset binding notification?");
        }
        select(spec, "notifyDispute", "Implement dispute notification?");
        output.println("Selected SPI methods: " + String.join(", ", spec.spi));
        output.println("Company/institution code: " + institutionCode);
        output.println("Maven coordinates: " + spec.groupId + ":" + spec.artifactId + ":" + spec.version);
        output.println("Java package: " + spec.packageName);
        output.println("Channel code: " + spec.channelCode + " (platform registration still required)");
        output.flush();
        return spec;
    }

    private boolean select(AdapterSpec spec, String method, String prompt) throws IOException {
        if ("y".equals(choose(prompt, "n", "y"))) {
            spec.spi.add(method);
            return true;
        }
        return false;
    }

    /** All fixed choices use arrow keys, including yes/no questions. */
    private String choose(String prompt, String... choices) throws IOException {
        return menu.choose(prompt, choices);
    }

    /** Free-form fields retain normal editable line input, with explicit cancellation semantics. */
    String ask(String prompt, String defaultValue) throws IOException {
        while (true) {
            String label = prompt;
            if (defaultValue != null) {
                label += " [" + defaultValue + "]";
            }
            output.flush();
            String line;
            try {
                line = input.readLine(label + ": ");
            } catch (UserInterruptException failure) {
                throw new GenerationException(130, "Initialization cancelled; no project generated");
            } catch (EndOfFileException failure) {
                throw new GenerationException(2, "Input ended before configuration was complete; no project generated");
            }
            String answer = line.trim();
            if (!answer.isEmpty()) {
                return answer;
            }
            if (defaultValue != null) {
                return defaultValue;
            }
            output.println("A value is required.");
        }
    }
}
