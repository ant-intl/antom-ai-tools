/* SPDX-License-Identifier: Apache-2.0 */
package com.example.adapter.customize.api;

import com.alibaba.fastjson.JSONObject;
import com.alipay.iacqintegrationhub.channel.sdk.spi.base.BaseChannelRequest;
import com.alipay.iacqintegrationhub.channel.sdk.spi.notify.request.PaymentNotifyRequest;
import com.example.adapter.extension.ChannelNotificationExtension;
import org.springframework.stereotype.Component;

/** Synthetic notification protocol used only by the CLI maintainer regression. */
@Component
public class NotifyPaymentApiCustomization implements ChannelNotificationExtension<BaseChannelRequest, PaymentNotifyRequest> {
    @Override
    public void validate(BaseChannelRequest request, String plainBody) {
        JSONObject payload = JSONObject.parseObject(plainBody);
        if (payload == null || payload.getString("reference") == null
                || payload.getString("extension") == null) {
            throw new IllegalArgumentException("Synthetic notification requires reference and extension");
        }
    }

    @Override
    public PaymentNotifyRequest map(BaseChannelRequest request, String plainBody) {
        JSONObject payload = JSONObject.parseObject(plainBody);
        JSONObject transparent = new JSONObject(true);
        transparent.put("extension", payload.getString("extension"));
        return PaymentNotifyRequest.builder()
                .paymentRequestId(payload.getString("reference"))
                .transparentInfo(transparent.toJSONString())
                .build();
    }
}
