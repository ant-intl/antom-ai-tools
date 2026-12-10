/* SPDX-License-Identifier: Apache-2.0 */
package [=packageName];

import com.alipay.iacqintegrationhub.channel.sdk.api.error.ResultCodeService;
import com.alipay.iacqintegrationhub.channel.sdk.api.http.PlatformChannelHttpService;
import com.alipay.iacqintegrationhub.channel.sdk.api.security.PlatformChannelSecurityService;
import com.alipay.iacqintegrationhub.channel.sdk.api.security.SecurityKeyMaterial;
import com.alipay.iacqintegrationhub.channel.sdk.api.security.SecuritySignRequest;
import com.alipay.iacqintegrationhub.channel.sdk.context.ChannelRequestContext;
import com.alipay.iacqintegrationhub.channel.sdk.spi.base.BaseChannelRequest;
import com.alipay.iacqintegrationhub.channel.sdk.spi.notify.request.PaymentNotifyRequest;
import org.junit.jupiter.api.Test;
import org.springframework.context.annotation.AnnotationConfigApplicationContext;
import java.lang.reflect.Method;
import java.lang.reflect.Modifier;
import java.util.Arrays;
import java.util.HashSet;
import java.util.Set;
import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.Mockito.mock;

/** Wiring-only tests: passing these does not establish institution protocol correctness. */
class GeneratedStructureTest {
    // The Maven cache can contain an older JAR with the same common-sdk coordinates.
    @Test
    void resolvedSdkProvidesTheCurrentContract() {
        requireSdkProperty(SecurityKeyMaterial.class, "CodeType", String.class);
        requireSdkProperty(SecuritySignRequest.class, "KeyBase64", String.class);
<#list capabilities as cap>
<#if cap.method == "initPayment">
        requireSdkProperty([=cap.responseType].class, "RedirectMethod", String.class);
        requireSdkProperty([=cap.responseType].class, "RedirectParams", java.util.Map.class);
<#elseif cap.method == "capture">
        requireSdkProperty([=cap.requestType].class, "CaptureMode", String.class);
<#elseif cap.method == "inquiryPayment">
        org.junit.jupiter.api.Assertions.assertNotNull(
                com.alipay.iacqintegrationhub.channel.sdk.enums.TransactionType.getByCode("PAY"),
                "The resolved common-sdk lacks non-card PAY. Check the bundled SDK and Maven cache.");
<#elseif cap.method == "inquiryRefund">
        requireSdkProperty([=cap.requestType].class, "TransparentInfo", String.class);
<#elseif cap.method == "cancel" || cap.method == "refund">
        requireSdkProperty([=cap.responseType].class, "TransparentInfo", String.class);
</#if>
</#list>
    }

    private static void requireSdkProperty(Class<?> type, String name, Class<?> expected) {
        assertDoesNotThrow(() -> {
            assertEquals(expected, type.getMethod("get" + name).getReturnType());
            type.getMethod("set" + name, expected);
        }, "Missing " + type.getSimpleName() + "." + name
                + ". Check the bundled common-sdk and Maven cache for a stale build of the same version.");
    }

    @Test
    void currentSdkFieldsAndContextAreAvailable() {
        BaseChannelRequest request = new BaseChannelRequest();
        request.setRuntimeEnv("synthetic-env");
        assertEquals("synthetic-env", request.getRuntimeEnv());
        assertEquals("synthetic-builder-env", BaseChannelRequest.builder()
                .runtimeEnv("synthetic-builder-env").build().getRuntimeEnv());
        PaymentNotifyRequest notification = PaymentNotifyRequest.builder()
                .paymentRequestId("synthetic-payment").transparentInfo("{\"reference\":\"synthetic-extension\"}").build();
        assertEquals("{\"reference\":\"synthetic-extension\"}", notification.getTransparentInfo());
        notification.setTransparentInfo("{\"reference\":\"synthetic-updated-extension\"}");
        assertEquals("{\"reference\":\"synthetic-updated-extension\"}", notification.getTransparentInfo());
        ChannelRequestContext.bind("[=channelCode]", "synthetic-merchant", null);
        try {
            assertEquals("[=channelCode]", ChannelRequestContext.current().getChannelCode());
            assertEquals("synthetic-merchant", ChannelRequestContext.current().getMerchantId());
            assertNull(ChannelRequestContext.current().getRuntimeEnv());
        } finally {
            ChannelRequestContext.clear();
        }
        assertThrows(IllegalStateException.class, ChannelRequestContext::current);
    }

    @Test
    void selectedSpiBeansAndMethodsAreWired() {
        try (AnnotationConfigApplicationContext context = new AnnotationConfigApplicationContext()) {
            context.registerBean(PlatformChannelHttpService.class, () -> mock(PlatformChannelHttpService.class));
            context.registerBean(PlatformChannelSecurityService.class, () -> mock(PlatformChannelSecurityService.class));
            context.registerBean(ResultCodeService.class, () -> mock(ResultCodeService.class));
            context.scan("[=packageName]");
            context.refresh();
<#list ["payment", "refund", "notify", "vault", "vaultNotify", "disputeNotify"] as family>
<#assign methods=[]><#list capabilities as cap><#if cap.family == family><#assign methods=methods+[cap]></#if></#list>
<#assign service="PaymentService"><#assign servicePackage=family>
<#if family == "refund"><#assign service="RefundService"></#if>
<#if family == "notify"><#assign service="NotificationService"></#if>
<#if family == "vault"><#assign service="VaultService"></#if>
<#if family == "vaultNotify"><#assign service="VaultNotificationService"><#assign servicePackage="notify"></#if>
<#if family == "disputeNotify"><#assign service="DisputeNotificationService"><#assign servicePackage="notify"></#if>
<#if methods?size gt 0>
            assertEquals(1, context.getBeansOfType(com.alipay.iacqintegrationhub.channel.sdk.spi.[=servicePackage].[=service].class).size());
            Object [=family] = context.getBean(com.alipay.iacqintegrationhub.channel.sdk.spi.[=servicePackage].[=service].class);
            assertSelectedSpiMethods(com.alipay.iacqintegrationhub.channel.sdk.spi.[=servicePackage].[=service].class,
                    [=family], new HashSet<>(Arrays.asList(<#list methods as method>
                            "[=method.method]([=method.requestType]):[=method.responseType]"<#sep>,</#list>)));
<#else>
            assertEquals(0, context.getBeansOfType(com.alipay.iacqintegrationhub.channel.sdk.spi.[=servicePackage].[=service].class).size());
</#if>
</#list>
        }
    }

    /** Check SPI overrides, not constructors or protocol implementation helpers. */
    private static void assertSelectedSpiMethods(Class<?> spi, Object bean, Set<String> expected) {
        Set<String> spiNames = new HashSet<>();
        for (Method method : spi.getMethods()) {
            spiNames.add(method.getName());
            if (Modifier.isAbstract(method.getModifiers())) {
                expected.add(signature(method));
            }
        }
        Set<String> actual = new HashSet<>();
        for (Class<?> type = bean.getClass(); type != null && type != Object.class; type = type.getSuperclass()) {
            for (Method method : type.getDeclaredMethods()) {
                if (Modifier.isPublic(method.getModifiers()) && !Modifier.isStatic(method.getModifiers())
                        && !method.isBridge() && !method.isSynthetic() && spiNames.contains(method.getName())) {
                    actual.add(signature(method));
                }
            }
        }
        assertEquals(expected, actual, "Missing, extra or incorrectly typed SPI overrides");
    }

    private static String signature(Method method) {
        StringBuilder signature = new StringBuilder(method.getName()).append('(');
        Class<?>[] parameters = method.getParameterTypes();
        for (int index = 0; index < parameters.length; index++) {
            if (index > 0) {
                signature.append(',');
            }
            signature.append(parameters[index].getName());
        }
        return signature.append("):").append(method.getReturnType().getName()).toString();
    }
}
