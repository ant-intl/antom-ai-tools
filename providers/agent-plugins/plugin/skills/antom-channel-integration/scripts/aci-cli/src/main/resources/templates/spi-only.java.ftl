package [=packageName].spi;

import com.alipay.iacqintegrationhub.channel.sdk.spi.[=servicePackage].[=serviceInterface];
<#assign methods=capabilities?filter(method -> method.family == family)>
<#assign imported=[]>
<#list methods as method><#list [method.requestType,method.responseType] as type><#if !imported?seq_contains(type)>
import [=type];
<#assign imported=imported+[type]>
</#if></#list></#list>
import org.springframework.stereotype.Component;

/** Entry points selected for this adapter. */
@Component
public class [=serviceClass] implements [=serviceInterface] {
<#if family == "notify" && !methods?filter(method -> method.method == "notifyPayment")?has_content>
    @Override
    public com.alipay.iacqintegrationhub.channel.sdk.spi.notify.request.PaymentNotifyRequest notifyPayment(
            com.alipay.iacqintegrationhub.channel.sdk.spi.base.BaseChannelRequest request) {
        throw new UnsupportedOperationException("notifyPayment is outside the selected scope");
    }
</#if>
<#list methods as method>
    @Override
    public [=method.responseName] [=method.method]([=method.requestName] request) {
        throw new UnsupportedOperationException("Implement [=method.method] using the institution protocol");
    }
</#list>
}
