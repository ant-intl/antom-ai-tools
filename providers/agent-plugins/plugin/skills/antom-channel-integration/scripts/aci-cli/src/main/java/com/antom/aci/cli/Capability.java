/* SPDX-License-Identifier: Apache-2.0 */
package com.antom.aci.cli;

import java.util.Arrays;
import java.util.List;

/** Adapter SPI methods supported by the generator with SDK 1.5.5. */
public enum Capability {
    PAY("pay", "payment", "Pay", "PAY"),
    INIT_PAYMENT("initPayment", "payment", "InitPayment", "INIT_PAYMENT"),
    AUTHORIZE("authorize", "payment", "Authorize", "AUTHORIZE"),
    AUTHENTICATE_AUTHORIZE("authenticateAuthorize", "payment", "AuthenticateAuthorize", "AUTHENTICATE_AUTHORIZE"),
    CANCEL("cancel", "payment", "Cancel", "CANCEL"),
    CAPTURE("capture", "payment", "Capture", "CAPTURE"),
    INQUIRY_PAYMENT("inquiryPayment", "payment", "InquiryPayment", "INQUIRY_PAYMENT"),
    REFUND("refund", "refund", "Refund", "REFUND"),
    INQUIRY_REFUND("inquiryRefund", "refund", "InquiryRefund", "INQUIRY_REFUND"),
    NOTIFY_PAYMENT("notifyPayment", "notify", "PaymentNotify", "PAYMENT_NOTIFICATION"),
    NOTIFY_ONLINE_BANK_PAYMENT("notifyOnlineBankPayment", "notify", "PaymentNotify", "ONLINE_BANK_PAYMENT_NOTIFICATION"),
    NOTIFY_CAPTURE("notifyCapture", "notify", "CaptureNotify", "CAPTURE_NOTIFICATION"),
    NOTIFY_CANCEL("notifyCancel", "notify", "CancelNotify", "CANCEL_NOTIFICATION"),
    NOTIFY_REFUND("notifyRefund", "notify", "RefundNotify", "REFUND_NOTIFICATION"),
    CONSULT("consult", "vault", "Consult", "VAULT_CONSULT"),
    APPLY_TOKEN("applyToken", "vault", "ApplyToken", "VAULT_APPLY_TOKEN"),
    REVOKE("revoke", "vault", "Revoke", "VAULT_REVOKE"),
    NOTIFY_VAULTING("notifyVaulting", "vaultNotify", "VaultingNotify", "VAULTING_NOTIFICATION"),
    NOTIFY_DISPUTE("notifyDispute", "disputeNotify", "DisputeNotify", "DISPUTE_NOTIFICATION");

    private final String method;
    private final String family;
    private final String model;
    private final String operation;

    Capability(String method, String family, String model, String operation) {
        this.method = method;
        this.family = family;
        this.model = model;
        this.operation = operation;
    }

    /** @return exact SDK method name */
    public String getMethod() { return method; }
    /** @return logical service family, distinct for the three notification interfaces */
    public String getFamily() { return family; }
    /** @return invocation-template operation constant */
    public String getOperation() { return operation; }
    /** @return class-name prefix for this method's mapping and test */
    public String getTitle() { return Character.toUpperCase(method.charAt(0)) + method.substring(1); }
    /** @return whether this method maps a notification instead of issuing HTTP */
    public boolean isNotification() { return "notify".equals(family) || family.endsWith("Notify"); }

    /** @return interface package segment from the actual SDK */
    public String getServicePackage() { return isNotification() ? "notify" : family; }

    /** @return actual SDK interface simple name */
    public String getServiceInterface() {
        if ("payment".equals(family)) { return "PaymentService"; }
        if ("refund".equals(family)) { return "RefundService"; }
        if ("vault".equals(family)) { return "VaultService"; }
        if ("vaultNotify".equals(family)) { return "VaultNotificationService"; }
        if ("disputeNotify".equals(family)) { return "DisputeNotificationService"; }
        return "NotificationService";
    }

    /** @return actual SDK interface fully qualified name */
    public String getServiceType() {
        return "com.alipay.iacqintegrationhub.channel.sdk.spi." + getServicePackage() + "." + getServiceInterface();
    }

    /** @return generated implementation class name */
    public String getServiceClass() { return "Channel" + getServiceInterface(); }

    /** @return whether this SDK notification receives an already typed request */
    public boolean isTypedNotification() { return isNotification() && !"notify".equals(family); }

    /** @return fully qualified standard input type */
    public String getRequestType() {
        if (isTypedNotification()) {
            return "com.alipay.iacqintegrationhub.channel.sdk.spi.notify.request." + model + "Request";
        }
        if (isNotification()) {
            return "com.alipay.iacqintegrationhub.channel.sdk.spi.base.BaseChannelRequest";
        }
        return "com.alipay.iacqintegrationhub.channel.sdk.spi." + family + ".request." + model + "Request";
    }

    /** @return fully qualified response or forwarded-notification type */
    public String getResponseType() {
        if (isTypedNotification()) {
            return "com.alipay.iacqintegrationhub.channel.sdk.spi.notify.response.NotifyResponse";
        }
        if (isNotification()) {
            return "com.alipay.iacqintegrationhub.channel.sdk.spi.notify.request." + model + "Request";
        }
        return "com.alipay.iacqintegrationhub.channel.sdk.spi." + family + ".response." + model + "Response";
    }

    /** @return simple request class name for generated Java imports */
    public String getRequestName() { return getRequestType().substring(getRequestType().lastIndexOf('.') + 1); }
    /** @return simple result class name for generated Java imports */
    public String getResponseName() { return getResponseType().substring(getResponseType().lastIndexOf('.') + 1); }

    /** @return security directions applicable to this SPI method */
    public List<String> getDirections() {
        if (isNotification()) {
            return Arrays.asList("notification");
        }
        return Arrays.asList("request", "response");
    }

    static Capability find(String method) {
        for (Capability capability : values()) {
            if (capability.method.equals(method)) {
                return capability;
            }
        }
        throw new GenerationException(2, "Unsupported or unconnected SPI method: " + method);
    }
}
