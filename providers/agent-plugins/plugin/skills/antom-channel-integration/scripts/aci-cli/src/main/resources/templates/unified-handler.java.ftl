package [=packageName].spi;

import com.alipay.iacqintegrationhub.channel.sdk.enums.NotifyType;
import com.alipay.iacqintegrationhub.channel.sdk.spi.notify.UnifiedNotificationHandler;
import com.alipay.iacqintegrationhub.channel.sdk.spi.notify.request.UnifiedNotificationRequest;
import org.springframework.stereotype.Component;

/** Shared webhook for the notification events in adapter-spec.json. */
@Component
public class ChannelUnifiedNotificationHandler implements UnifiedNotificationHandler {
    @Override
    public void verify(UnifiedNotificationRequest request) {
        throw new UnsupportedOperationException("Implement webhook verification or override verifyAndDecrypt");
    }

    @Override
    public NotifyType identifyNotifyType(UnifiedNotificationRequest request) {
        throw new UnsupportedOperationException("Identify the event from the verified body");
    }
}
