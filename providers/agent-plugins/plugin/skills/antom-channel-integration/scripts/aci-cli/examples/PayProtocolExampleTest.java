/* SPDX-License-Identifier: Apache-2.0 */
package com.example.channel.adapter;

import com.alibaba.fastjson.JSON;
import com.alibaba.fastjson.JSONObject;
import com.alipay.iacqintegrationhub.channel.sdk.api.error.ResultCodeApi;
import com.alipay.iacqintegrationhub.channel.sdk.api.error.ResultCodeService;
import com.alipay.iacqintegrationhub.channel.sdk.api.http.*;
import com.alipay.iacqintegrationhub.channel.sdk.api.security.*;
import com.alipay.iacqintegrationhub.channel.sdk.context.ChannelRequestContext;
import com.alipay.iacqintegrationhub.channel.sdk.model.base.Result;
import com.alipay.iacqintegrationhub.channel.sdk.spi.payment.request.PayRequest;
import com.example.channel.adapter.customize.api.PayApiCustomization;
import com.example.channel.adapter.customize.security.ChannelSecurityCustomization;
import com.example.channel.adapter.customize.transport.ChannelTransportCustomization;
import com.example.channel.adapter.extension.message.InboundChannelMessage;
import com.example.channel.adapter.model.ChannelHttpResult;
import com.example.channel.adapter.model.ChannelOutboundRequest;
import com.example.channel.adapter.spi.ChannelPaymentService;
import com.example.channel.adapter.template.ChannelInvocationTemplate;
import com.example.channel.adapter.support.ChannelIntegrationException;
import java.security.SecureRandom;
import java.util.Base64;
import java.util.Collections;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.InOrder;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

/** Fictitious protocol for pay-rules.json. Exercise the generated SPI with mock host services. */
class PayProtocolExampleTest {
    private final PlatformChannelSecurityService security = mock(PlatformChannelSecurityService.class);
    private final PlatformChannelHttpService http = mock(PlatformChannelHttpService.class);
    private final ResultCodeService codes = mock(ResultCodeService.class);
    private final PayRequest input = JSON.parseObject("{\"channelCode\":\"example\",\"paymentRequestId\":\"0007\","
            + "\"paymentAmount\":{\"value\":\"125\",\"currency\":\"USD\"},\"order\":{\"goods\":["
            + "{\"goodsName\":\"Pen\",\"goodsQuantity\":2},{\"goodsName\":\"Pad\",\"goodsQuantity\":1}]}}", PayRequest.class);
    private static final String REPLY = "{ \"iv\":\"AQIDBAUGBwgJCgsM\", \"data\":\"cmVwbHk=\" }";
    private ChannelPaymentService spi;

    @BeforeEach
    void bindHost() {
        ChannelRequestContext.bind("example", "mock-merchant", null);
        ChannelInvocationTemplate template = new ChannelInvocationTemplate(new Envelope(security),
                new ChannelTransportCustomization(), http);
        spi = new ChannelPaymentService(template, Collections.singletonList(new PayApiCustomization() {
            @Override
            protected Result mapResult(PayRequest request, ChannelHttpResult response, JSONObject body) {
                return codes.mapping(request.getChannelCode(), body.getString("code"), body.getString("message"),
                        ResultCodeApi.PAY.getCode());
            }
        }));
        doAnswer(call -> { input.setPath("/orders"); return null; }).when(http).prepareRoute(same(input), any(), any());
    }

    @AfterEach
    void clearHost() {
        ChannelRequestContext.clear();
    }

    private void exchange(String wireReply) {
        when(security.encrypt(any())).thenAnswer(call -> {
            SecurityEncryptRequest request = call.getArgument(0);
            assertEquals("mock-merchant", request.getMerchantId());
            assertEquals(SecurityCipherAlgorithm.AES, request.getAlgorithm());
            assertEquals(SecurityCipherMode.GCM, request.getParameters().getMode());
            assertEquals(Integer.valueOf(128), request.getParameters().getTagBitLength());
            assertEquals(12, Base64.getDecoder().decode(request.getParameters().getIvBase64()).length);
            assertEquals(JSON.parse("{\"order\":{\"reference\":\"0007\",\"minorUnits\":125},\"items\":["
                    + "{\"name\":\"Pen\",\"quantity\":2},{\"name\":\"Pad\",\"quantity\":1}]}"), JSON.parse(request.getContent()));
            return "b3JkZXI=";
        });
        when(security.sign(any())).thenReturn("synthetic-signature");
        when(http.executeFixedUrl(same(input), any())).thenAnswer(call -> {
            HttpRequest wire = call.getArgument(1);
            assertEquals("synthetic-signature", wire.getHeaders().get("X-Signature"));
            verify(security).sign(argThat(r -> r.getContent().equals(wire.getBody())
                    && r.getAlgorithm() == SecuritySignAlgorithm.RSA2 && r.getKeyBase64() == null));
            JSONObject envelope = JSON.parseObject(wire.getBody());
            assertEquals("b3JkZXI=", envelope.getString("data"));
            verify(security).encrypt(argThat(r -> r.getParameters().getIvBase64().equals(envelope.getString("iv"))));
            return HttpResponse.builder().statusCode(200).body(wireReply)
                    .headers(Collections.singletonMap("x-signature", "reply-signature")).build();
        });
        when(security.verify(any())).thenAnswer(call -> {
            SecurityVerifyRequest request = call.getArgument(0);
            return REPLY.equals(request.getContent()) && "reply-signature".equals(request.getSignature());
        });
    }

    @Test
    void mapsItemsAndProtectsExactWireText() {
        exchange(REPLY);
        when(security.decrypt(any())).thenReturn("{\"code\":\"OK\",\"message\":\"Accepted\",\"data\":{\"reference\":\"A1\"}}");
        when(codes.mapping("example", "OK", "Accepted", "pay")).thenReturn(Result.success());
        assertEquals("A1", spi.pay(input).getPaymentId());
        InOrder order = inOrder(security, http, codes);
        order.verify(http).prepareRoute(same(input), any(), any());
        order.verify(security).encrypt(any());
        order.verify(security).sign(any());
        order.verify(http).executeFixedUrl(same(input), any());
        order.verify(security).verify(any());
        order.verify(security).decrypt(argThat(r -> "cmVwbHk=".equals(r.getCiphertext())
                && "AQIDBAUGBwgJCgsM".equals(r.getParameters().getIvBase64())));
        order.verify(codes).mapping("example", "OK", "Accepted", "pay");
    }

    @Test
    void changedWireWhitespaceStopsBeforeDecryption() {
        exchange(REPLY + " ");
        assertThrows(SecurityException.class, () -> spi.pay(input));
        verify(security).verify(any());
        verify(security, never()).decrypt(any());
        verifyNoInteractions(codes);
    }

    @Test
    void missingItemNameStopsBeforeEncryptionAndHttp() {
        input.getOrder().getGoods().get(1).setGoodsName(null);
        assertThrows(ChannelIntegrationException.class, () -> spi.pay(input));
        verifyNoInteractions(security, codes);
        verify(http, never()).executeFixedUrl(any(), any());
    }

    /** Example hooks only. The institution defines the actual envelope and header names. */
    private static final class Envelope extends ChannelSecurityCustomization {
        private final SecureRandom random = new SecureRandom();

        Envelope(PlatformChannelSecurityService platform) { super(platform); }

        @Override
        protected SecurityEncryptRequest buildPayRequestEncrypt(ChannelOutboundRequest message) {
            byte[] iv = new byte[12];
            random.nextBytes(iv);
            String encoded = Base64.getEncoder().encodeToString(iv);
            SecurityEncryptRequest request = new SecurityEncryptRequest();
            request.setContent(message.getSerializedBody());
            SecurityCipherParameters parameters = new SecurityCipherParameters();
            parameters.setIvBase64(encoded);
            request.setParameters(parameters);
            JSONObject envelope = new JSONObject(true);
            envelope.put("iv", encoded);
            message.setBody(envelope);
            return request;
        }

        @Override
        protected void applyPayRequestEncrypt(ChannelOutboundRequest message, String ciphertext) {
            message.getBody().put("data", ciphertext);
            message.setRawBody(message.getSerializedBody());
        }

        @Override
        protected SecuritySignRequest buildPayRequestSign(ChannelOutboundRequest message) {
            SecuritySignRequest request = new SecuritySignRequest();
            request.setContent(message.getSerializedBody());
            return request;
        }

        @Override
        protected void applyPayRequestSign(ChannelOutboundRequest message, String signature) {
            message.putHeader("X-Signature", signature);
        }

        @Override
        protected SecurityVerifyRequest buildPayResponseVerify(InboundChannelMessage message, String wire) {
            SecurityVerifyRequest request = new SecurityVerifyRequest();
            request.setContent(wire);
            request.setSignature(message.getHeader("X-Signature"));
            return request;
        }

        @Override
        protected SecurityDecryptRequest buildPayResponseDecrypt(InboundChannelMessage message, String verified) {
            JSONObject envelope = JSON.parseObject(verified);
            SecurityDecryptRequest request = new SecurityDecryptRequest();
            request.setCiphertext(envelope.getString("data"));
            SecurityCipherParameters parameters = new SecurityCipherParameters();
            parameters.setIvBase64(envelope.getString("iv"));
            request.setParameters(parameters);
            return request;
        }
    }
}
