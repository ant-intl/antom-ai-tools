/* SPDX-License-Identifier: Apache-2.0 */
package com.example.adapter.customize.api;

import com.alipay.iacqintegrationhub.channel.sdk.api.config.ChannelRouteKey;
import com.alipay.iacqintegrationhub.channel.sdk.api.error.ResultCodeService;
import com.alipay.iacqintegrationhub.channel.sdk.spi.payment.request.PayRequest;
import com.example.adapter.extension.ChannelMessageSecurity;
import com.example.adapter.extension.ChannelTransport;
import com.example.adapter.extension.message.InboundChannelMessage;
import com.example.adapter.model.ChannelOutboundRequest;
import java.util.Collections;
import java.util.Map;
import org.springframework.stereotype.Component;

/** A second synthetic payment protocol, assembled by the real generated SPI's typed Spring list. */
@Component
public class PayV9ApiCustomization extends PayApiCustomization {
    public PayV9ApiCustomization(ResultCodeService resultCodes) {
        super(resultCodes);
    }

    @Override
    public ChannelRouteKey getRouteKey() {
        return ChannelRouteKey.V9;
    }

    @Override
    public boolean matches(PayRequest request) {
        String reference = request.getPaymentRequestId();
        return reference != null && reference.startsWith("synthetic-v9/");
    }

    @Override
    public Map<String, String> mapUrlParameters(PayRequest request) {
        return Collections.singletonMap("reference", request.getPaymentRequestId());
    }

    @Override
    public ChannelTransport transport(ChannelTransport defaults) {
        return outbound -> {
            defaults.customize(outbound);
            outbound.setMethod("PUT");
            outbound.getQueryParameters().put("protocol", "v9");
        };
    }

    @Override
    public ChannelMessageSecurity security(ChannelMessageSecurity defaults) {
        return new ChannelMessageSecurity() {
            private boolean protectedThisRequest;

            @Override
            public void protectRequestToChannel(ChannelOutboundRequest request) {
                if (request.getRouteKey() != ChannelRouteKey.V9 || !"PUT".equals(request.getMethod())) {
                    throw new IllegalStateException("Synthetic V9 transport must run before V9 security");
                }
                defaults.protectRequestToChannel(request);
                request.putHeader("Protocol-Security", "synthetic-v9");
                protectedThisRequest = true;
            }

            @Override
            public String unprotectResponseFromChannel(InboundChannelMessage response) {
                if (!protectedThisRequest || response.getRouteKey() != ChannelRouteKey.V9) {
                    throw new IllegalStateException("Synthetic V9 response requires the security instance used for its request");
                }
                String verified = defaults.unprotectResponseFromChannel(response);
                return verified.replace("synthetic-payment", "synthetic-v9-payment");
            }

            @Override
            public String unprotectNotificationFromChannel(InboundChannelMessage notification) {
                return defaults.unprotectNotificationFromChannel(notification);
            }
        };
    }
}
