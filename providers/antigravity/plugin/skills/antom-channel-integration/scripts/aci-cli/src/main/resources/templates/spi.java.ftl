/* SPDX-License-Identifier: Apache-2.0 */
package [=packageName].spi;

import com.alipay.iacqintegrationhub.channel.sdk.spi.[=servicePackage].[=serviceInterface];
import [=packageName].extension.ChannelRoutes;
<#assign methods=capabilities?filter(method -> method.family == family)>
<#assign extension=notificationFamily?then("ChannelNotificationExtension", "ChannelApiExtension")>
import [=packageName].extension.[=extension];
import [=packageName].model.ChannelOperation;
import [=packageName].template.ChannelInvocationTemplate;
<#assign importedTypes=[]>
<#list methods as method>
<#if !importedTypes?seq_contains(method.requestType)>
import [=method.requestType];
<#assign importedTypes=importedTypes+[method.requestType]>
</#if>
<#if !importedTypes?seq_contains(method.responseType)>
import [=method.responseType];
<#assign importedTypes=importedTypes+[method.responseType]>
</#if>
</#list>
<#if qualifyPaymentNotifications && notificationFamily>
import org.springframework.beans.factory.annotation.Qualifier;
</#if>
import org.springframework.stereotype.Component;

import java.util.List;

/** Registers protocol implementations for each selected AIS SDK method. */
@Component
public class [=serviceClass] implements [=serviceInterface] {
<#if family == "notify" && !methods?filter(method -> method.method == "notifyPayment")?has_content>
    @Override
    public com.alipay.iacqintegrationhub.channel.sdk.spi.notify.request.PaymentNotifyRequest notifyPayment(
            com.alipay.iacqintegrationhub.channel.sdk.spi.base.BaseChannelRequest request) {
        throw new UnsupportedOperationException("notifyPayment is outside the selected scope");
    }
</#if>
    private final ChannelInvocationTemplate template;
<#list methods as method>
    private final List<[=extension]<[=method.requestName], [=method.responseName]>> [=method.method]Protocols;
</#list>

    public [=serviceClass](ChannelInvocationTemplate template,
<#list methods as method>
            <#if qualifyPaymentNotifications && (method.method == "notifyPayment" || method.method == "notifyOnlineBankPayment")>@Qualifier("[=method.method]") </#if>List<[=extension]<[=method.requestName], [=method.responseName]>> [=method.method]Protocols<#sep>,</#sep><#if method?is_last>) {</#if>
</#list>
        this.template = template;
<#list methods as method>
        this.[=method.method]Protocols = ChannelRoutes.register([=method.method]Protocols, [=extension]::getRouteKey);
</#list>
    }
<#list methods as method>

    @Override
    public [=method.responseName] [=method.method]([=method.requestName] request) {
        return template.[=notificationFamily?then("executeNotification", "execute")](ChannelOperation.[=method.operation], request, [=method.method]Protocols);
    }
</#list>
}
