/* SPDX-License-Identifier: Apache-2.0 */
package [=packageName].model;

import com.alipay.iacqintegrationhub.channel.sdk.api.config.ChannelRouteService;

/**
 * Channel operations supported by the adapter. Outbound calls default to POST;
 * ChannelTransportCustomization may override the method for channel-specific requirements.
 */
public enum ChannelOperation {
    PAY("POST", ChannelRouteService.OPERATION_PAY),
    INIT_PAYMENT("POST", ChannelRouteService.OPERATION_INIT_PAYMENT),
    AUTHORIZE("POST", ChannelRouteService.OPERATION_AUTHORIZE),
    AUTHENTICATE_AUTHORIZE("POST", ChannelRouteService.OPERATION_AUTHENTICATE_AUTHORIZE),
    CANCEL("POST", ChannelRouteService.OPERATION_CANCEL),
    CAPTURE("POST", ChannelRouteService.OPERATION_CAPTURE),
    INQUIRY_PAYMENT("POST", ChannelRouteService.OPERATION_INQUIRY_PAYMENT),
    REFUND("POST", ChannelRouteService.OPERATION_REFUND),
    INQUIRY_REFUND("POST", ChannelRouteService.OPERATION_INQUIRY_REFUND),
    PAYMENT_NOTIFICATION(null, null),
    ONLINE_BANK_PAYMENT_NOTIFICATION(null, null),
    CAPTURE_NOTIFICATION(null, null),
    CANCEL_NOTIFICATION(null, null),
    REFUND_NOTIFICATION(null, null),
    VAULT_CONSULT("POST", ChannelRouteService.OPERATION_VAULT_CONSULT),
    VAULT_APPLY_TOKEN("POST", ChannelRouteService.OPERATION_VAULT_APPLY_TOKEN),
    VAULT_REVOKE("POST", ChannelRouteService.OPERATION_VAULT_REVOKE),
    VAULTING_NOTIFICATION(null, null),
    DISPUTE_NOTIFICATION(null, null);

    /** Parameter-center operation for outbound routing. */
    private final String routeOperation;

    /**
     * Default HTTP method for outbound calls; null for notifications with no downstream call.
     */
    private final String defaultHttpMethod;

    ChannelOperation(String defaultHttpMethod, String routeOperation) {
        this.routeOperation = routeOperation;
        this.defaultHttpMethod = defaultHttpMethod;
    }

    /** Parameter-center operation for outbound routing. */
    public String getRouteOperation() {
        return routeOperation;
    }

    /**
     * Returns the default HTTP method, which the restricted transport extension may override.
     */
    public String getDefaultHttpMethod() {
        return defaultHttpMethod;
    }
}
