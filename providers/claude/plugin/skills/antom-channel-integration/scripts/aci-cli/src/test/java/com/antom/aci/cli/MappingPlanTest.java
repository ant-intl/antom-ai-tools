/* SPDX-License-Identifier: Apache-2.0 */
package com.antom.aci.cli;

import java.util.Arrays;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

class MappingPlanTest {
    @Test
    void onlyAcceptsDeclaredScalarFieldsOfSelectedSpis() {
        AdapterSpec spec = GeneratorTest.spec("pay");
        AdapterSpec.SpiFieldMappings mapping = mapped(spec, "pay");
        mapping.request.add(row("paymentAmount.value", "amount.value-cents", "integer"));
        mapping.response.add(row("paymentAmount.value", "result.amount", "number"));
        Map<String, Object> plan = MappingPlan.create(spec, Collections.singletonList(Capability.PAY));
        assertTrue(plan.containsKey("pay"));
        mapping.response.set(0, row("result.resultCode", "code", "string"));
        assertThrows(GenerationException.class, () -> MappingPlan.create(spec, Collections.singletonList(Capability.PAY)));
        mapping.response.clear();
        mapped(spec, "refund").request.add(row("paymentRequestId", "ref", "string"));
        assertThrows(GenerationException.class, () -> MappingPlan.create(spec, Collections.singletonList(Capability.PAY)));
    }

    @Test
    void rejectsMagicFieldsInjectionAndStructuralConflicts() {
        AdapterSpec spec = GeneratorTest.spec("pay");
        AdapterSpec.SpiFieldMappings mapping = mapped(spec, "pay");
        for (String invalid : Arrays.asList("payload.__proto__.field", "payload.Class", "z\" + arbitrary", "data.a.b.c.d.e.f")) {
            mapping.request = Collections.singletonList(row("paymentRequestId", invalid, "string"));
            assertEquals(2, assertThrows(GenerationException.class,
                    () -> MappingPlan.create(spec, Collections.singletonList(Capability.PAY))).exitCode);
        }
        mapping.request = Arrays.asList(row("paymentRequestId", "data", "string"),
                row("paymentAmount.value", "data.amount", "integer"));
        assertThrows(GenerationException.class, () -> MappingPlan.create(spec, Collections.singletonList(Capability.PAY)));
        mapping.request = Collections.singletonList(row("rawBody", "message", "string"));
        assertThrows(GenerationException.class, () -> MappingPlan.create(spec, Collections.singletonList(Capability.PAY)));
    }

    @Test
    void groupsFieldsByTheirPairedObjectList() {
        AdapterSpec spec = GeneratorTest.spec("pay");
        AdapterSpec.SpiFieldMappings mapping = mapped(spec, "pay");
        mapping.request.add(row("order.goods[].goodsName", "basket.items[].name", "string"));
        mapping.request.add(row("order.goods[].goodsUnitAmount.value", "basket.items[].unit.cents", "integer"));
        Map<?, ?> pay = (Map<?, ?>) MappingPlan.create(spec, Collections.singletonList(Capability.PAY)).get("pay");
        Map<?, ?> request = (Map<?, ?>) pay.get("request");
        List<?> arrays = (List<?>) request.get("arrays");
        assertEquals(1, arrays.size());
        Map<?, ?> array = (Map<?, ?>) arrays.get(0);
        assertEquals("order.goods", array.get("aisPath"));
        assertEquals("basket.items", array.get("institutionPath"));
        assertEquals(2, ((List<?>) array.get("rows")).size());
    }

    @Test
    void rejectsMismatchedOrAmbiguouslyPairedArrayPaths() {
        AdapterSpec spec = GeneratorTest.spec("pay");
        AdapterSpec.SpiFieldMappings mapping = mapped(spec, "pay");
        for (AdapterSpec.FieldMapping invalid : Arrays.asList(
                row("order.goods[].goodsName", "basket.item.name", "string"),
                row("order.goods[].goodsName", "basket.items[].products[].name", "string"),
                row("order.goods[].goodsName", "basket.items[]", "string"),
                row("order.goods[].goodsName", "basket.items[0].name", "string"),
                row("order.goods.goodsName", "basket.item.name", "string"),
                row("order.orderAmount[].value", "basket.items[].name", "string"),
                row("order.goods[].goodsName", "level1.level2.level3.items[].name.value", "string"))) {
            mapping.request = Collections.singletonList(invalid);
            assertThrows(GenerationException.class, () -> MappingPlan.create(spec, Collections.singletonList(Capability.PAY)));
        }
        AdapterSpec.FieldMapping first = row("order.goods[].goodsName", "basket.items[].name", "string");
        mapping.request = Arrays.asList(first, row("order.goods[].goodsQuantity", "cart[].quantity", "integer"));
        assertThrows(GenerationException.class, () -> MappingPlan.create(spec, Collections.singletonList(Capability.PAY)));
        mapping.request = Arrays.asList(first, row("paymentRequestId", "basket.items.id", "string"));
        assertThrows(GenerationException.class, () -> MappingPlan.create(spec, Collections.singletonList(Capability.PAY)));
    }

    @Test
    void disallowsOutboundNotificationMappingsAndInferredAcks() {
        AdapterSpec spec = GeneratorTest.spec("notifyDispute");
        AdapterSpec.SpiFieldMappings mapping = mapped(spec, "notifyDispute");
        mapping.request.add(row("disputeId", "id", "string"));
        assertThrows(GenerationException.class, () -> MappingPlan.create(spec, Collections.singletonList(Capability.NOTIFY_DISPUTE)));
        mapping.request.clear();
        mapping.response.add(row("responseText", "ack", "string"));
        assertThrows(GenerationException.class, () -> MappingPlan.create(spec, Collections.singletonList(Capability.NOTIFY_DISPUTE)));
    }

    private static AdapterSpec.SpiFieldMappings mapped(AdapterSpec spec, String method) {
        AdapterSpec.SpiFieldMappings mapping = new AdapterSpec.SpiFieldMappings();
        spec.fieldMappings.put(method, mapping);
        return mapping;
    }

    private static AdapterSpec.FieldMapping row(String ais, String institution, String type) {
        AdapterSpec.FieldMapping mapping = new AdapterSpec.FieldMapping();
        mapping.aisField = ais;
        mapping.institutionField = institution;
        mapping.type = type;
        mapping.required = true;
        return mapping;
    }
}
