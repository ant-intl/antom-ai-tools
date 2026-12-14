/* SPDX-License-Identifier: Apache-2.0 */
package [=packageName].extension;

import com.alipay.iacqintegrationhub.channel.sdk.api.config.ChannelRouteKey;

import java.util.ArrayList;
import java.util.Collections;
import java.util.EnumSet;
import java.util.List;
import java.util.Objects;
import java.util.function.Function;
import java.util.function.Predicate;

/** Validates the implementations for a single SPI and selects its protocol for each request. */
public final class ChannelRoutes {

    private ChannelRoutes() {
    }

    /** Validates route keys and takes an immutable copy of the SPI's implementations. */
    public static <T> List<T> register(List<T> implementations, Function<T, ChannelRouteKey> routeKey) {
        Objects.requireNonNull(implementations, "implementations");
        Objects.requireNonNull(routeKey, "routeKey");
        if (implementations.isEmpty()) {
            throw new IllegalArgumentException("At least one channel implementation is required");
        }
        List<T> registered = new ArrayList<>(implementations);
        EnumSet<ChannelRouteKey> keys = EnumSet.noneOf(ChannelRouteKey.class);
        for (T implementation : registered) {
            Objects.requireNonNull(implementation, "implementation");
            ChannelRouteKey key = Objects.requireNonNull(routeKey.apply(implementation), "routeKey");
            if (!keys.add(key)) {
                throw new IllegalArgumentException("Channel route is already registered: " + key);
            }
        }
        return Collections.unmodifiableList(registered);
    }

    /** Selects from the registered list. DEFAULT is evaluated only if no named route matched. */
    public static <T> T select(List<T> registered, Function<T, ChannelRouteKey> routeKey,
                               Predicate<T> matches) {
        T defaults = null;
        T selected = null;
        for (T implementation : registered) {
            ChannelRouteKey key = routeKey.apply(implementation);
            if (key == ChannelRouteKey.DEFAULT) {
                defaults = implementation;
            } else if (matches.test(implementation)) {
                if (selected != null) {
                    throw new IllegalArgumentException("Multiple channel routes match: " + routeKey.apply(selected) + ", " + key);
                }
                selected = implementation;
            }
        }
        if (selected != null) {
            return selected;
        }
        if (defaults != null && matches.test(defaults)) {
            return defaults;
        }
        throw new IllegalArgumentException("No registered channel route matches the request");
    }
}
