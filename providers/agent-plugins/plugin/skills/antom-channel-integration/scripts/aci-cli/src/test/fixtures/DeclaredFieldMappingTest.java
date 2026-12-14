/* SPDX-License-Identifier: Apache-2.0 */
package com.example.adapter;

import com.alibaba.fastjson.JSONArray;
import com.alibaba.fastjson.JSONObject;
import com.alipay.iacqintegrationhub.channel.sdk.model.base.Amount;
import com.alipay.iacqintegrationhub.channel.sdk.model.base.Result;
import com.alipay.iacqintegrationhub.channel.sdk.model.payment.Good;
import com.alipay.iacqintegrationhub.channel.sdk.model.payment.Order;
import com.alipay.iacqintegrationhub.channel.sdk.model.payment.Transaction;
import com.alipay.iacqintegrationhub.channel.sdk.spi.base.BaseChannelRequest;
import com.alipay.iacqintegrationhub.channel.sdk.spi.notify.request.PaymentNotifyRequest;
import com.alipay.iacqintegrationhub.channel.sdk.spi.payment.request.InquiryPaymentRequest;
import com.alipay.iacqintegrationhub.channel.sdk.spi.payment.request.PayRequest;
import com.alipay.iacqintegrationhub.channel.sdk.spi.payment.response.InquiryPaymentResponse;
import com.alipay.iacqintegrationhub.channel.sdk.spi.payment.response.PayResponse;
import com.example.adapter.customize.api.InquiryPaymentApiCustomization;
import com.example.adapter.customize.api.NotifyPaymentApiCustomization;
import com.example.adapter.customize.api.PayApiCustomization;
import com.example.adapter.model.ChannelHttpResult;
import com.example.adapter.support.ChannelIntegrationException;
import org.junit.jupiter.api.Test;

import java.util.Arrays;
import java.util.Collections;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

class DeclaredFieldMappingTest {
    private static final String REPLY = "{\"record\":{\"id\":\"received-id\",\"amount\":240}}";
    private static final Result FIXTURE_RESULT = new Result();

    @Test
    void emitsDeclaredNestedInstitutionFieldsAndRejectsMissingOrLossyValues() {
        PayRequest request = new PayRequest();
        request.setPaymentRequestId("example-reference");
        PayApiCustomization generated = new PayApiCustomization();
        assertThrows(ChannelIntegrationException.class, () -> generated.mapRequestBody(request));
        Amount amount = new Amount();
        amount.setValue("240");
        amount.setCurrency("USD");
        request.setPaymentAmount(amount);
        Order order = new Order();
        order.setGoods(Collections.emptyList());
        request.setOrder(order);
        JSONObject body = generated.mapRequestBody(request);
        assertEquals("example-reference", body.getString("ref"));
        assertEquals("240", body.getJSONObject("amount").get("value").toString());
        assertEquals("USD", body.getJSONObject("amount").getString("currency"));
        assertFalse(body.containsKey("paymentRequestId"));
        amount.setValue("2.4");
        assertThrows(ChannelIntegrationException.class, () -> generated.mapRequestBody(request));
    }

    @Test
    void writesEachGoodOnceWithAllMappedFieldsInOrder() {
        PayRequest request = new PayRequest();
        request.setPaymentRequestId("ref-1");
        Amount paymentAmount = amount("240");
        paymentAmount.setCurrency("USD");
        request.setPaymentAmount(paymentAmount);
        PayApiCustomization generated = new PayApiCustomization();
        assertThrows(ChannelIntegrationException.class, () -> generated.mapRequestBody(request));
        Order order = new Order();
        request.setOrder(order);
        order.setGoods(Arrays.asList(good("Notebook", 2, amount("120")), good("Pen", null, null)));

        JSONObject body = generated.mapRequestBody(request);
        assertEquals("ref-1", body.getString("ref"));
        JSONArray items = body.getJSONObject("basket").getJSONArray("items");
        assertEquals(2, items.size());
        assertEquals("Notebook", items.getJSONObject(0).getString("name"));
        assertEquals(2, items.getJSONObject(0).getIntValue("quantity"));
        assertEquals(120, items.getJSONObject(0).getJSONObject("unit").getIntValue("cents"));
        assertEquals("Pen", items.getJSONObject(1).getString("name"));
        assertFalse(items.getJSONObject(1).containsKey("quantity"));
        assertFalse(items.getJSONObject(1).containsKey("unit"));

        order.setGoods(Collections.singletonList(good(null, 1, null)));
        assertTrue(assertThrows(ChannelIntegrationException.class,
                () -> generated.mapRequestBody(request)).getMessage().contains("order.goods[0].goodsName"));
        order.setGoods(Collections.singletonList(null));
        assertThrows(ChannelIntegrationException.class, () -> generated.mapRequestBody(request));
        order.setGoods(Collections.emptyList());
        assertTrue(generated.mapRequestBody(request).getJSONObject("basket").getJSONArray("items").isEmpty());
    }

    @Test
    void assemblesOneTypedTransactionPerInstitutionElement() {
        List<Transaction> records = inquiry("{\"record\":{\"redirect\":\"test\",\"entries\":["
                + "{\"id\":\"tx-1\",\"type\":\"capture\",\"amount\":{\"cents\":240}},{\"id\":\"tx-2\"}]}}").getTransactions();
        assertEquals(2, records.size());
        assertEquals("tx-1", records.get(0).getTransactionId());
        assertEquals("capture", records.get(0).getTransactionType());
        assertEquals("240", records.get(0).getTransactionAmount().getValue());
        assertEquals("tx-2", records.get(1).getTransactionId());
        assertNull(records.get(1).getTransactionType());
        assertNull(records.get(1).getTransactionAmount());
        InquiryPaymentResponse empty = inquiry("{\"record\":{\"redirect\":\"test\",\"entries\":[]}}");
        assertEquals("test", empty.getNormalUrl());
        assertTrue(empty.getTransactions().isEmpty());

        for (String payload : Arrays.asList("{}", "{\"record\":{\"entries\":{}}}",
                "{\"record\":{\"entries\":[null]}}", "{\"record\":{\"entries\":[1]}}")) {
            assertThrows(ChannelIntegrationException.class, () -> inquiry(payload));
        }
        assertTrue(assertThrows(ChannelIntegrationException.class,
                () -> inquiry("{\"record\":{\"entries\":[{\"id\":\"ok\"},{}]}}"))
                .getMessage().contains("record.entries[1].id"));
    }

    private static Amount amount(String value) {
        Amount amount = new Amount();
        amount.setValue(value);
        return amount;
    }

    private static Good good(String name, Integer quantity, Amount unit) {
        Good good = new Good();
        good.setGoodsName(name);
        good.setGoodsQuantity(quantity);
        good.setGoodsUnitAmount(unit);
        return good;
    }

    private static InquiryPaymentResponse inquiry(String payload) {
        InquiryPaymentApiCustomization customized = new InquiryPaymentApiCustomization() {
            @Override
            protected Result mapResult(InquiryPaymentRequest input, ChannelHttpResult wire, JSONObject institution) {
                return FIXTURE_RESULT;
            }
        };
        return customized.mapResponse(new InquiryPaymentRequest(), new ChannelHttpResult(200, Collections.emptyMap(), payload));
    }

    @Test
    void mapsPlaintextToActualSdkFieldsAndRequiresTheExplicitResultHook() {
        ChannelHttpResult reply = new ChannelHttpResult(200, Collections.emptyMap(), REPLY);
        PayRequest request = new PayRequest();
        assertThrows(UnsupportedOperationException.class, () -> new PayApiCustomization().mapResponse(request, reply));
        PayApiCustomization customized = new PayApiCustomization() {
            @Override
            protected Result mapResult(PayRequest input, ChannelHttpResult wire, JSONObject institution) {
                return FIXTURE_RESULT;
            }
        };
        PayResponse response = customized.mapResponse(request, reply);
        assertEquals("received-id", response.getPaymentId());
        assertEquals("240", response.getPaymentAmount().getValue());
        assertNull(response.getPaymentAmount().getCurrency());
        assertSame(FIXTURE_RESULT, response.getResult());
        ChannelHttpResult wrongType = new ChannelHttpResult(200, Collections.emptyMap(),
                "{\"record\":{\"id\":\"received-id\",\"amount\":\"240\"}}");
        assertThrows(ChannelIntegrationException.class, () -> customized.mapResponse(request, wrongType));
    }

    @Test
    void mapsNotificationFieldsWithoutGeneratingAnAcknowledgment() {
        String body = "{\"object\":{\"id\":\"notice-id\",\"amount\":25}}";
        BaseChannelRequest request = new BaseChannelRequest();
        assertThrows(UnsupportedOperationException.class, () -> new NotifyPaymentApiCustomization().map(request, body));
        NotifyPaymentApiCustomization customized = new NotifyPaymentApiCustomization() {
            @Override
            protected void completeNotification(BaseChannelRequest input, JSONObject institution, PaymentNotifyRequest mapped) {
                mapped.setResult(FIXTURE_RESULT);
            }
        };
        PaymentNotifyRequest notice = customized.map(request, body);
        assertEquals("notice-id", notice.getPaymentId());
        assertEquals("25", notice.getPaymentAmount().getValue());
        assertSame(FIXTURE_RESULT, notice.getResult());
    }
}
