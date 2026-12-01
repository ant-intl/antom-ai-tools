package [=packageName];

import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

class GeneratedStructureTest {
    @Test
    void selectedSpiMethodsAreDeclared() throws Exception {
<#list capabilities as item>
        assertEquals([=item.responseType].class, [=packageName].spi.[=item.serviceClass].class
                .getDeclaredMethod("[=item.method]", [=item.requestType].class).getReturnType());
</#list>
<#if unifiedNotifications?has_content>
        assertTrue(com.alipay.iacqintegrationhub.channel.sdk.spi.notify.UnifiedNotificationHandler.class
                .isAssignableFrom([=packageName].spi.ChannelUnifiedNotificationHandler.class));
</#if>
    }
}
