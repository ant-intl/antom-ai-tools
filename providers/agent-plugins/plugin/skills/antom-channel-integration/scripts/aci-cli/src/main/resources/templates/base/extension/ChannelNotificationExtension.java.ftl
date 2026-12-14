/* SPDX-License-Identifier: Apache-2.0 */
package [=packageName].extension;

import com.alipay.iacqintegrationhub.channel.sdk.api.config.ChannelRouteKey;
import com.alipay.iacqintegrationhub.channel.sdk.spi.base.BaseChannelRequest;

/**
 * Customization points for one protocol implementation of a channel notification.
 *
 * <p>This extension matches the original notification and selects its channel security rules.
 * Validation and mapping receive plaintext after security processing.</p>
 *
 * @param <REQUEST> platform-supplied notification input
 * @param <RESPONSE> platform-standard notification result defined by common-sdk
 */
public interface ChannelNotificationExtension<REQUEST extends BaseChannelRequest, RESPONSE> {

    /** Local protocol key used to select the mapping and security rules. */
    default ChannelRouteKey getRouteKey() {
        return ChannelRouteKey.DEFAULT;
    }

    /** Tests whether this protocol accepts the original notification. Do not change the request. */
    default boolean matches(REQUEST request) {
        return getRouteKey() == ChannelRouteKey.DEFAULT;
    }

    /** Supplies security rules for the selected notification protocol. */
    default ChannelMessageSecurity security(ChannelMessageSecurity defaults) {
        return defaults;
    }

    /**
     * Validates channel notification plaintext after signature verification and decryption.
     *
     * @param request platform request and routing context
     * @param plainBody notification plaintext after configured security processing
     */
    void validate(REQUEST request, String plainBody);

    /**
     * Maps validated channel notification plaintext to a platform-standard notification request.
     *
     * @param request platform request and routing context
     * @param plainBody validated notification plaintext
     * @return platform-standard notification request
     */
    RESPONSE map(REQUEST request, String plainBody);
}
