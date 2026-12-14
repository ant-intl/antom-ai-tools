/* SPDX-License-Identifier: Apache-2.0 */
package [=packageName].customize.api;

import [=capability.requestType];
import [=capability.responseType];
import [=packageName].extension.ChannelNotificationExtension;
<#if mappingPlan?? && mappingPlan.response.hasMappings>
import com.alibaba.fastjson.JSONObject;
import [=packageName].support.FieldMappings;
<#if mappingPlan.response.arrays?has_content>
import java.util.ArrayList;
import java.util.List;
</#if>
</#if>
<#if qualifyPaymentNotifications && (capability.method == "notifyPayment" || capability.method == "notifyOnlineBankPayment")>
import org.springframework.beans.factory.annotation.Qualifier;
</#if>
import org.springframework.stereotype.Component;

/** Default notification protocol mapping for [=capability.method]. */
@Component
<#if qualifyPaymentNotifications && (capability.method == "notifyPayment" || capability.method == "notifyOnlineBankPayment")>
@Qualifier("[=capability.method]")
</#if>
public class [=capability.title]ApiCustomization implements ChannelNotificationExtension<[=capability.requestName], [=capability.responseName]> {
    @Override
    public void validate([=capability.requestName] request, String plainBody) {
<#if mappingPlan?? && mappingPlan.response.hasMappings>
        if (request == null) throw new IllegalArgumentException("AIS notification request is required");
        // Add institution business validation after security processing.
<#else>
        // TODO: Validate the confirmed notification fields after security processing.
        throw new UnsupportedOperationException("Implement [=capability.method] validation");
</#if>
    }

    @Override
    public [=capability.responseName] map([=capability.requestName] request, String plainBody) {
<#if mappingPlan?? && mappingPlan.response.hasMappings>
        JSONObject institution = FieldMappings.parse(plainBody);
        [=capability.responseName] mapped = mapNotificationFields(institution);
        completeNotification(request, institution, mapped);
        return mapped;
    }

    protected [=capability.responseName] mapNotificationFields(JSONObject institution) {
<#include "response-fields.ftl">
    }

    protected void completeNotification([=capability.requestName] request, JSONObject institution,
            [=capability.responseName] mapped) {
        // TODO: Complete the agreed AIS notification result and acknowledgment, if applicable.
        throw new UnsupportedOperationException("Complete [=capability.method] notification mapping");
<#else>
        // TODO: Map authenticated plaintext using the confirmed notification contract.
<#if capability.typedNotification>
        // Return NotifyResponse according to the confirmed host contract.
</#if>
        throw new UnsupportedOperationException("Implement [=capability.method] notification mapping");
</#if>
    }
}
