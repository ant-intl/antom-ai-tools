/* SPDX-License-Identifier: Apache-2.0 */
package [=packageName];

import com.alibaba.fastjson.JSONObject;
import com.alipay.iacqintegrationhub.channel.sdk.api.http.HttpRequest;
import com.alipay.iacqintegrationhub.channel.sdk.api.http.HttpResponse;
import com.alipay.iacqintegrationhub.channel.sdk.api.http.PlatformChannelHttpService;
import com.alipay.iacqintegrationhub.channel.sdk.api.config.ChannelRouteKey;
import com.alipay.iacqintegrationhub.channel.sdk.spi.base.BaseChannelRequest;
<#list capabilities as cap>
<#if cap.method == "refund" || cap.method == "cancel">
import com.alipay.iacqintegrationhub.channel.sdk.spi.base.TransparentInfoResponse;
<#break>
</#if>
</#list>
import com.alipay.iacqintegrationhub.channel.sdk.spi.notify.request.DisputeNotifyRequest;
import com.alipay.iacqintegrationhub.channel.sdk.spi.notify.request.UnifiedNotificationRequest;
import com.alipay.iacqintegrationhub.channel.sdk.spi.payment.request.AuthorizeRequest;
import com.alipay.iacqintegrationhub.channel.sdk.spi.payment.response.AuthorizeResponse;
import com.alipay.iacqintegrationhub.channel.sdk.spi.payment.request.PayRequest;
<#list capabilities as cap>
<#if cap.method == "cancel" || cap.method == "refund" || cap.method == "inquiryRefund">
import [=cap.requestType];
import [=cap.responseType];
</#if>
</#list>
import [=packageName].extension.ChannelApiExtension;
import [=packageName].extension.ChannelMessageSecurity;
import [=packageName].extension.ChannelNotificationExtension;
import [=packageName].extension.ChannelRoutes;
import [=packageName].extension.ChannelTransport;
import [=packageName].model.ChannelHttpResult;
import [=packageName].model.ChannelOperation;
import [=packageName].model.ChannelOutboundRequest;
import [=packageName].support.ChannelIntegrationException;
import [=packageName].template.ChannelInvocationTemplate;
import java.util.Arrays;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

/** Framework behavior only; real institution acceptance belongs to the SPI delivery scenarios. */
class TemplateRuntimeTest {
    private final PlatformChannelHttpService http = mock(PlatformChannelHttpService.class);
    private final ChannelMessageSecurity security = mock(ChannelMessageSecurity.class);
    private final ChannelTransport transport = mock(ChannelTransport.class);
    private final ChannelInvocationTemplate template = new ChannelInvocationTemplate(security, transport, http);
    private final PayRequest request = new PayRequest();

    @Test
    void bodylessGetKeepsAbsentBodyAndPlatformOwnedRoute() {
        doAnswer(call -> {
            ChannelOutboundRequest message = call.getArgument(0);
            message.setMethod("GET");
            message.setRawBody(null);
            return null;
        }).when(transport).customize(any());
        when(http.executeDynamicUrl(same(request), anyMap(), any())).thenReturn(response(200, "accepted"));
        when(security.unprotectResponseFromChannel(any())).thenReturn("accepted");

        assertEquals("accepted", template.executeDynamicUrl(ChannelOperation.PAY, request, mapping(null, false)));
        HttpRequest sent = sentRequest();
        assertEquals("GET", sent.getMethod());
        assertNull(sent.getBody());
        verify(http).executeDynamicUrl(same(request), eq(Collections.emptyMap()), any());
        verify(http).prepareRoute(request, "pay", ChannelRouteKey.DEFAULT);
        verifyNoMoreInteractions(http);
    }

    @Test
    void headerSignatureSeesTheExactRawTextSuppliedToHttp() {
        String raw = "<order>one\n&amp;two</order>";
        doAnswer(call -> {
            ChannelOutboundRequest message = call.getArgument(0);
            message.setRawBody(raw);
            message.setContentType(null);
            message.putHeader("Content-Type", "text/plain; charset=utf-8");
            return null;
        }).when(transport).customize(any());
        doAnswer(call -> {
            ChannelOutboundRequest message = call.getArgument(0);
            message.putHeader("Signed-Body", message.getSerializedBody());
            return null;
        }).when(security).protectRequestToChannel(any());
        when(http.executeDynamicUrl(same(request), anyMap(), any())).thenReturn(response(200, "accepted"));
        template.executeDynamicUrl(ChannelOperation.PAY, request, mapping(null, false));

        HttpRequest sent = sentRequest();
        assertEquals(raw, sent.getBody());
        assertNull(sent.getContentType());
        assertEquals("text/plain; charset=utf-8", sent.getHeaders().get("Content-Type"));
        assertEquals(sent.getBody(), sent.getHeaders().get("Signed-Body"));
    }

    @Test
    void encryptedTextIsNotWrappedOrReserializedAsJson() {
        doAnswer(call -> {
            ChannelOutboundRequest message = call.getArgument(0);
            message.setRawBody("encoded-test-ciphertext");
            return null;
        }).when(security).protectRequestToChannel(any());
        when(http.executeDynamicUrl(same(request), anyMap(), any())).thenReturn(response(200, "accepted"));
        template.executeDynamicUrl(ChannelOperation.PAY, request, mapping(new JSONObject(), false));
        assertEquals("encoded-test-ciphertext", sentRequest().getBody());
    }

    @Test
    void explicitlyAcceptedBusinessErrorIsSecuredBeforeMapping() {
        when(http.executeDynamicUrl(same(request), anyMap(), any())).thenReturn(response(422, "signed-error"));
        when(security.unprotectResponseFromChannel(any())).thenReturn("business-rejected");
        assertEquals("business-rejected", template.executeDynamicUrl(ChannelOperation.PAY, request,
                mapping(new JSONObject(), true)));
        verify(security).unprotectResponseFromChannel(argThat(message ->
                Integer.valueOf(422).equals(message.getStatusCode()) && "signed-error".equals(message.getRawBody())));
    }

    @Test
    void defaultPolicyRejectsHttpFailureBeforeResponseSecurity() {
        when(http.executeDynamicUrl(same(request), anyMap(), any())).thenReturn(response(502, "bad gateway"));
        ChannelIntegrationException failure = assertThrows(ChannelIntegrationException.class,
                () -> template.executeDynamicUrl(ChannelOperation.PAY, request, mapping(new JSONObject(), false)));
        assertTrue(failure.getMessage().contains("status=502"));
        verify(security, never()).unprotectResponseFromChannel(any());
    }

    @Test
    void emptyHttpResultFailsClearlyWithoutResponseSecurity() {
        assertThrows(ChannelIntegrationException.class,
                () -> template.executeDynamicUrl(ChannelOperation.PAY, request, mapping(new JSONObject(), false)));
        verify(security, never()).unprotectResponseFromChannel(any());
    }

    @Test
    void requestSecurityFailureStopsHttpForFixedAndDynamicCalls() {
        doThrow(new SecurityException("test protection failure")).when(security).protectRequestToChannel(any());
        assertThrows(SecurityException.class,
                () -> template.executeFixedUrl(ChannelOperation.PAY, request, mapping(new JSONObject(), false)));
        assertThrows(SecurityException.class,
                () -> template.executeDynamicUrl(ChannelOperation.PAY, request, mapping(new JSONObject(), false)));
        verify(http, times(2)).prepareRoute(request, "pay", ChannelRouteKey.DEFAULT);
        verify(http, never()).executeFixedUrl(any(), any());
        verify(http, never()).executeDynamicUrl(any(), anyMap(), any());
    }

    @Test
    void switchingBetweenJsonAndRawBodiesDoesNotKeepStaleText() {
        JSONObject json = new JSONObject(true);
        json.put("reference", "one");
        ChannelOutboundRequest message = new ChannelOutboundRequest(ChannelOperation.PAY, request, json);
        assertEquals(json.toJSONString(), message.getSerializedBody());
        message.setRawBody("raw");
        assertNull(message.getBody());
        assertEquals("raw", message.getSerializedBody());
        message.setBody(json);
        assertEquals(json.toJSONString(), message.getSerializedBody());
        message.setRawBody(null);
        assertNull(message.getSerializedBody());
    }

    @Test
    void mappedSnapshotAndFinalBodyHaveIndependentOrderedTopLevelFields() {
        JSONObject mapped = new JSONObject(true);
        mapped.put("reference", "one");
        mapped.put("amount", "2");
        ChannelOutboundRequest message = new ChannelOutboundRequest(ChannelOperation.PAY, request, mapped);
        mapped.put("reference", "changed-after-mapping");
        assertEquals("one", message.getBody().getString("reference"));
        message.getMappedBody().put("reference", "changed-copy");
        assertEquals("one", message.getMappedBody().getString("reference"));
        assertEquals("one", message.getBody().getString("reference"));
        message.getBody().put("Signature", "synthetic");
        assertFalse(message.getMappedBody().containsKey("Signature"));
        assertEquals("{\"reference\":\"one\",\"amount\":\"2\",\"Signature\":\"synthetic\"}",
                message.getSerializedBody());
    }

    @Test
    void latestNamedRouteIsPreparedBeforeBodyMappingAndSecurity() {
        doAnswer(call -> {
            request.setDomain("https://synthetic.example.invalid");
            request.setPath("/v9/payments/{reference}");
            return null;
        }).when(http).prepareRoute(request, "pay", ChannelRouteKey.V9);
        when(http.executeDynamicUrl(same(request), anyMap(), any())).thenReturn(response(200, "accepted"));
        ChannelApiExtension<PayRequest, String> extension = new ChannelApiExtension<PayRequest, String>() {
            @Override public ChannelRouteKey getRouteKey() { return ChannelRouteKey.V9; }
            @Override public boolean matches(PayRequest input) { return true; }
            @Override public void validate(PayRequest input) { }
            @Override public Map<String, String> mapUrlParameters(PayRequest input) {
                return Collections.singletonMap("reference", "sample/id");
            }
            @Override public JSONObject mapRequestBody(PayRequest input) {
                assertEquals("/v9/payments/{reference}", input.getPath());
                return new JSONObject();
            }
            @Override public String mapResponse(PayRequest input, ChannelHttpResult result) { return "accepted"; }
        };
        ChannelApiExtension<PayRequest, String> defaults = spy(mapping(new JSONObject(), false));
        assertEquals("accepted", template.execute(ChannelOperation.PAY, request, Arrays.asList(defaults, extension)));
        verify(defaults, never()).validate(any());
        org.mockito.InOrder order = inOrder(http, security);
        order.verify(http).prepareRoute(request, "pay", ChannelRouteKey.V9);
        order.verify(security).protectRequestToChannel(any());
        order.verify(http).executeDynamicUrl(same(request), eq(Collections.singletonMap("reference", "sample/id")), any());
        verify(http, never()).executeFixedUrl(any(), any());
    }

    @Test
    void defaultRouteUsesThePreparedFixedPathWithoutMappingUrlParameters() {
        doAnswer(call -> {
            request.setPath("/payments");
            return null;
        }).when(http).prepareRoute(request, "pay", ChannelRouteKey.DEFAULT);
        when(http.executeFixedUrl(same(request), any())).thenReturn(response(200, "accepted"));
        when(security.unprotectResponseFromChannel(any())).thenReturn("accepted");
        ChannelApiExtension<PayRequest, String> defaults = spy(mapping(new JSONObject(), false));

        assertEquals("accepted", template.execute(ChannelOperation.PAY, request,
                Arrays.asList(named(ChannelRouteKey.V9, false), defaults)));
        verify(defaults, never()).mapUrlParameters(any());
        verify(http).executeFixedUrl(same(request), any());
        verify(http, never()).executeDynamicUrl(any(), anyMap(), any());
    }

    @Test
    void invalidOrAmbiguousProtocolsFailBeforePreparingAPlatformRoute() {
        ChannelApiExtension<PayRequest, String> first = named(ChannelRouteKey.V9, true);
        ChannelApiExtension<PayRequest, String> duplicate = named(ChannelRouteKey.V9, false);
        assertThrows(IllegalArgumentException.class, () -> ChannelRoutes.register(
                Arrays.asList(first, duplicate), ChannelApiExtension::getRouteKey));

        ChannelApiExtension<PayRequest, String> second = named(ChannelRouteKey.V8, true);
        assertThrows(IllegalArgumentException.class,
                () -> template.execute(ChannelOperation.PAY, request, Arrays.asList(first, second)));

        ChannelApiExtension<PayRequest, String> restrictedDefault = spy(mapping(new JSONObject(), false));
        doReturn(false).when(restrictedDefault).matches(request);
        assertThrows(IllegalArgumentException.class,
                () -> template.execute(ChannelOperation.PAY, request, Arrays.asList(restrictedDefault, duplicate)));
        verifyNoInteractions(http, transport, security);
    }

    @Test
    void matchingNamedProtocolNeverFallsBackWhenItsRouteFails() {
        ChannelApiExtension<PayRequest, String> defaults = spy(mapping(new JSONObject(), false));
        ChannelApiExtension<PayRequest, String> selected = named(ChannelRouteKey.V9, true);
        doThrow(new IllegalArgumentException("Synthetic route is not configured"))
                .when(http).prepareRoute(request, "pay", ChannelRouteKey.V9);

        assertThrows(IllegalArgumentException.class,
                () -> template.execute(ChannelOperation.PAY, request, Arrays.asList(defaults, selected)));
        verify(http).prepareRoute(request, "pay", ChannelRouteKey.V9);
        verify(defaults, never()).validate(any());
        verifyNoMoreInteractions(http);
        verifyNoInteractions(transport, security);
    }

    @Test
    void notificationSelectsLocalSecurityBeforePlaintextMappingWithoutPreparingAnHttpRoute() {
        BaseChannelRequest notification = new BaseChannelRequest();
        notification.setRawBody("synthetic-signed-notification");
        Map<String, String> incomingHeaders = new LinkedHashMap<>();
        incomingHeaders.put("Protocol", "V9");
        notification.setRequestHeaders(incomingHeaders);
        ChannelMessageSecurity namedSecurity = mock(ChannelMessageSecurity.class);
        when(namedSecurity.unprotectNotificationFromChannel(any())).thenAnswer(call -> {
            [=packageName].extension.message.InboundChannelMessage message = call.getArgument(0);
            assertEquals(ChannelRouteKey.V9, message.getRouteKey());
            assertEquals("synthetic-signed-notification", message.getRawBody());
            assertThrows(UnsupportedOperationException.class, () -> message.getHeaders().put("Protocol", "changed"));
            return "synthetic-plaintext";
        });
        ChannelNotificationExtension<BaseChannelRequest, String> named =
                new ChannelNotificationExtension<BaseChannelRequest, String>() {
                    @Override public ChannelRouteKey getRouteKey() { return ChannelRouteKey.V9; }
                    @Override public boolean matches(BaseChannelRequest input) {
                        return "V9".equals(input.getRequestHeaders().get("Protocol"));
                    }
                    @Override public ChannelMessageSecurity security(ChannelMessageSecurity defaults) { return namedSecurity; }
                    @Override public void validate(BaseChannelRequest input, String plainBody) {
                        assertEquals("synthetic-plaintext", plainBody);
                    }
                    @Override public String map(BaseChannelRequest input, String plainBody) { return plainBody; }
                };

        assertEquals("synthetic-plaintext", template.executeNotification(ChannelOperation.PAYMENT_NOTIFICATION,
                notification, Collections.singletonList(named)));
        assertEquals("V9", notification.getRequestHeaders().get("Protocol"));
        verifyNoInteractions(http, transport, security);
    }

    @Test
    void onlineBankNotificationUsesVerifiedPlaintextOnTheSharedWebhook() {
        UnifiedNotificationRequest shared = new UnifiedNotificationRequest();
        shared.setRawBody("synthetic-ciphertext");
        shared.setVerifiedBody("verified-event");
        ChannelNotificationExtension<BaseChannelRequest, String> mapping =
                new ChannelNotificationExtension<BaseChannelRequest, String>() {
                    @Override public void validate(BaseChannelRequest input, String plainBody) {
                        assertEquals("verified-event", plainBody);
                    }
                    @Override public String map(BaseChannelRequest input, String plainBody) { return plainBody; }
                };
        assertEquals("verified-event", template.executeNotification(ChannelOperation.ONLINE_BANK_PAYMENT_NOTIFICATION,
                shared, Collections.singletonList(mapping)));
        shared.setVerifiedBody(null);
        assertThrows(NullPointerException.class, () -> template.executeNotification(
                ChannelOperation.ONLINE_BANK_PAYMENT_NOTIFICATION, shared, Collections.singletonList(mapping)));
        verifyNoInteractions(security, http, transport);

        BaseChannelRequest dedicated = new BaseChannelRequest();
        dedicated.setRawBody("synthetic-ciphertext");
        when(security.unprotectNotificationFromChannel(any())).thenReturn("verified-event");
        assertEquals("verified-event", template.executeNotification(ChannelOperation.ONLINE_BANK_PAYMENT_NOTIFICATION,
                dedicated, Collections.singletonList(mapping)));
        verify(security).unprotectNotificationFromChannel(argThat(message -> "synthetic-ciphertext".equals(message.getRawBody())));
    }

    @Test
    void disputeNotificationUsesTheSharedVerifiedBodyOrVerifiesTheDedicatedMessage() {
        ChannelNotificationExtension<DisputeNotifyRequest, String> mapping =
                new ChannelNotificationExtension<DisputeNotifyRequest, String>() {
                    @Override public void validate(DisputeNotifyRequest input, String plainBody) { }
                    @Override public String map(DisputeNotifyRequest input, String plainBody) { return plainBody; }
                };
        DisputeNotifyRequest shared = new DisputeNotifyRequest();
        shared.setRawBody("shared-ciphertext");
        shared.setVerifiedBody("shared-plaintext");
        assertEquals("shared-plaintext", template.executeNotification(ChannelOperation.DISPUTE_NOTIFICATION,
                shared, Collections.singletonList(mapping)));
        verifyNoInteractions(security);

        DisputeNotifyRequest dedicated = new DisputeNotifyRequest();
        dedicated.setRawBody("dedicated-ciphertext");
        when(security.unprotectNotificationFromChannel(any())).thenReturn("dedicated-plaintext");
        assertEquals("dedicated-plaintext", template.executeNotification(ChannelOperation.DISPUTE_NOTIFICATION,
                dedicated, Collections.singletonList(mapping)));
        verify(security).unprotectNotificationFromChannel(argThat(message -> "dedicated-ciphertext".equals(message.getRawBody())));
        verifyNoInteractions(http, transport);
    }

    @Test
    void routeFailureStopsMappingAndInstitutionHttp() {
        doThrow(new IllegalArgumentException("Synthetic route is not configured"))
                .when(http).prepareRoute(request, "pay", ChannelRouteKey.DEFAULT);
        ChannelApiExtension<PayRequest, String> extension = spy(mapping(new JSONObject(), false));
        assertThrows(IllegalArgumentException.class,
                () -> template.executeDynamicUrl(ChannelOperation.PAY, request, extension));
        verify(extension, never()).mapRequestBody(any());
        verifyNoInteractions(security, transport);
        verify(http, never()).executeDynamicUrl(any(), anyMap(), any());
    }

    @Test
    void declaredTransparentInfoMergesForBothHttpModesWithoutChangingTheRequest() {
        for (boolean dynamic : new boolean[]{false, true}) {
            AuthorizeRequest original = new AuthorizeRequest();
            Map<String, String> prior = new LinkedHashMap<>();
            prior.put("unknown", "preserved");
            prior.put("shared", "request");
            prior.put("nullable", "request");
            original.setTransparentInfo(prior);
            AuthorizeResponse mapped = new AuthorizeResponse();
            mapped.setTransparentInfo("{\"shared\":\"response\",\"nullable\":null,\"added\":{\"nested\":true}}");
            when(http.executeFixedUrl(same(original), any())).thenReturn(response(200, "accepted"));
            when(http.executeDynamicUrl(same(original), anyMap(), any())).thenReturn(response(200, "accepted"));
            ChannelApiExtension<AuthorizeRequest, AuthorizeResponse> extension = returning(mapped);
            AuthorizeResponse result = dynamic
                    ? template.executeDynamicUrl(ChannelOperation.AUTHORIZE, original, extension)
                    : template.executeFixedUrl(ChannelOperation.AUTHORIZE, original, extension);
            assertSame(mapped, result);
            JSONObject merged = JSONObject.parseObject(result.getTransparentInfo());
            assertEquals("preserved", merged.getString("unknown"));
            assertEquals("response", merged.getString("shared"));
            assertTrue(merged.containsKey("nullable"));
            assertNull(merged.get("nullable"));
            assertTrue(merged.getJSONObject("added").getBooleanValue("nested"));
            assertEquals(prior, original.getTransparentInfo());
            assertEquals("request", prior.get("nullable"));
        }
        assertEquals("authorize", ChannelOperation.AUTHORIZE.getRouteOperation());
        assertEquals("authenticateAuthorize", ChannelOperation.AUTHENTICATE_AUTHORIZE.getRouteOperation());
        assertEquals("initPayment", ChannelOperation.INIT_PAYMENT.getRouteOperation());
    }

<#list capabilities as cap>
<#if cap.method == "refund" || cap.method == "cancel">
    @Test
    void [=cap.method]ResponseInheritsMetadataAndFallsBackOnInvalidUpdates() {
        [=cap.requestName] input = new [=cap.requestName]();
        String snapshot = "{\"keep\":\"original\",\"shared\":\"before\"}";
        input.setTransparentInfo(snapshot);
        when(http.executeFixedUrl(same(input), any())).thenReturn(response(200, "accepted"));
        [=cap.responseName] mapped = new [=cap.responseName]();
        TransparentInfoResponse metadata = assertInstanceOf(TransparentInfoResponse.class, mapped);
        metadata.setTransparentInfo("{\"shared\":\"after\"}");
        assertSame(mapped, template.executeFixedUrl(ChannelOperation.[=cap.operation], input, returning(mapped)));
        JSONObject merged = JSONObject.parseObject(metadata.getTransparentInfo());
        assertEquals("original", merged.getString("keep"));
        assertEquals("after", merged.getString("shared"));
        metadata.setTransparentInfo("[]");
        assertSame(mapped, template.executeFixedUrl(ChannelOperation.[=cap.operation], input, returning(mapped)));
        assertEquals(JSONObject.parseObject(snapshot), JSONObject.parseObject(metadata.getTransparentInfo()));
        assertEquals(snapshot, input.getTransparentInfo());
    }

<#elseif cap.method == "inquiryRefund">
    @Test
    void inquiryRefundRejectsInvalidMetadataBeforeTransport() {
        InquiryRefundRequest input = JSONObject.parseObject("{\"transparentInfo\":\"[]\"}", InquiryRefundRequest.class);
        assertThrows(IllegalArgumentException.class, () -> template.executeFixedUrl(
                ChannelOperation.INQUIRY_REFUND, input, returning(new InquiryRefundResponse())));
        verify(http).prepareRoute(input, "inquiryRefund", ChannelRouteKey.DEFAULT);
        verifyNoMoreInteractions(http);
        verifyNoInteractions(security, transport);
    }

</#if>
</#list>
    private <I extends BaseChannelRequest, O> ChannelApiExtension<I, O> returning(O mapped) {
        return new ChannelApiExtension<I, O>() {
            @Override public void validate(I input) { }
            @Override public JSONObject mapRequestBody(I input) { return new JSONObject(); }
            @Override public O mapResponse(I input, ChannelHttpResult result) { return mapped; }
        };
    }

    private HttpRequest sentRequest() {
        ArgumentCaptor<HttpRequest> sent = ArgumentCaptor.forClass(HttpRequest.class);
        verify(http).executeDynamicUrl(same(request), anyMap(), sent.capture());
        return sent.getValue();
    }

    private HttpResponse response(int status, String body) {
        return HttpResponse.builder().statusCode(status).headers(Collections.emptyMap()).body(body).build();
    }

    private ChannelApiExtension<PayRequest, String> named(ChannelRouteKey key, boolean matches) {
        return new ChannelApiExtension<PayRequest, String>() {
            @Override public ChannelRouteKey getRouteKey() { return key; }
            @Override public boolean matches(PayRequest input) { return matches; }
            @Override public void validate(PayRequest input) { }
            @Override public JSONObject mapRequestBody(PayRequest input) { return new JSONObject(); }
            @Override public String mapResponse(PayRequest input, ChannelHttpResult result) { return result.getBody(); }
        };
    }

    private ChannelApiExtension<PayRequest, String> mapping(JSONObject body, boolean acceptsBusinessError) {
        return new ChannelApiExtension<PayRequest, String>() {
            @Override
            public void validate(PayRequest input) {
                assertSame(request, input);
            }

            @Override
            public JSONObject mapRequestBody(PayRequest input) {
                return body;
            }

            @Override
            public boolean acceptResponseStatus(int statusCode) {
                if (acceptsBusinessError && statusCode == 422) {
                    return true;
                }
                return ChannelApiExtension.super.acceptResponseStatus(statusCode);
            }

            @Override
            public String mapResponse(PayRequest input, ChannelHttpResult result) {
                return result.getBody();
            }
        };
    }
}
