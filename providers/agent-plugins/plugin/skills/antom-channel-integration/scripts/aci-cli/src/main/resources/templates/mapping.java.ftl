/* SPDX-License-Identifier: Apache-2.0 */
package [=packageName].customize.api;

import com.alibaba.fastjson.JSONObject;
import [=capability.requestType];
import [=capability.responseType];
import [=packageName].extension.ChannelApiExtension;
import [=packageName].model.ChannelHttpResult;
<#if mappingPlan??>
import [=packageName].support.FieldMappings;
<#if mappingPlan.request.arrays?has_content>
import com.alibaba.fastjson.JSONArray;
</#if>
<#if mappingPlan.response.hasMappings>
import com.alipay.iacqintegrationhub.channel.sdk.model.base.Result;
import java.util.Objects;
</#if>
<#if mappingPlan.request.arrays?has_content || mappingPlan.response.arrays?has_content>
import java.util.List;
</#if>
<#if mappingPlan.response.arrays?has_content>
import java.util.ArrayList;
</#if>
</#if>
import org.springframework.stereotype.Component;

import java.util.Collections;
import java.util.Map;

<#macro writeRequestField row index target indent sourcePath>
<#if row.parents?has_content>
[=indent]Object value[=index] = null;
[=indent]if (<#list row.parents as parent>[=parent.getter] != null<#sep> && </#sep></#list>) {
[=indent]    value[=index] = [=row.getter];
[=indent]}
<#else>
[=indent]Object value[=index] = [=row.getter];
</#if>
[=indent]FieldMappings.writeInstitution([=target], "[=row.institutionField]", FieldMappings.toInstitution(
[=indent]        value[=index], "[=row.type]", [=row.required?c], [=sourcePath]));
</#macro>

/** Default protocol mapping for [=capability.method]. */
@Component
public class [=capability.title]ApiCustomization implements ChannelApiExtension<[=capability.requestName], [=capability.responseName]> {
    @Override
    public void validate([=capability.requestName] request) {
<#if mappingPlan?? && mappingPlan.request.hasMappings>
        if (request == null) throw new IllegalArgumentException("AIS request is required");
        // Add institution business validation; the mapper checks required fields and scalar types.
<#else>
        // TODO: Validate the fields required by the confirmed channel protocol.
        throw new UnsupportedOperationException("Implement [=capability.method] validation");
</#if>
    }

    @Override
    public JSONObject mapRequestBody([=capability.requestName] request) {
<#if mappingPlan?? && mappingPlan.request.hasMappings>
        JSONObject mapped = new JSONObject(true);
<#list mappingPlan.request.scalars as row>
<@writeRequestField row=row index=row?index target="mapped" indent="        " sourcePath=('"' + row.aisField + '"')/>
</#list>
<#list mappingPlan.request.arrays as pair>
        {
<#if pair.parents?has_content>
            List<[=pair.elementClass]> sourceList = null;
            if (<#list pair.parents as parent>[=parent.getter] != null<#sep> && </#sep></#list>) {
                sourceList = [=pair.getter];
            }
<#else>
            List<[=pair.elementClass]> sourceList = [=pair.getter];
</#if>
            if (FieldMappings.hasAisArray(sourceList, [=pair.required?c], "[=pair.aisPath]")) {
                JSONArray mappedList = new JSONArray(sourceList.size());
                int index = 0;
                for ([=pair.elementClass] sourceElement : sourceList) {
                    String sourcePath = "[=pair.aisPath][" + index++ + "]";
                    FieldMappings.requireAisElement(sourceElement, sourcePath);
                    JSONObject mappedElement = new JSONObject(true);
<#list pair.rows as row>
<@writeRequestField row=row index=("Array" + row?index?c) target="mappedElement" indent="                    " sourcePath=('sourcePath + ".' + row.aisField + '"')/>
</#list>
                    mappedList.add(mappedElement);
                }
                FieldMappings.writeInstitution(mapped, "[=pair.institutionPath]", mappedList);
            }
        }
</#list>
        return mapped;
<#else>
        // TODO: Map fields; do not fabricate success or forward the standard DTO unchanged.
        throw new UnsupportedOperationException("Implement [=capability.method] request mapping");
</#if>
    }

    @Override
    public Map<String, String> mapUrlParameters([=capability.requestName] request) {
        // TODO: Return raw placeholder values if the platform route uses a dynamic path.
        return Collections.emptyMap();
    }

    @Override
    public [=capability.responseName] mapResponse([=capability.requestName] request, ChannelHttpResult response) {
<#if mappingPlan?? && mappingPlan.response.hasMappings>
        JSONObject institution = FieldMappings.parse(response.getBody());
        [=capability.responseName] mapped = mapResponseFields(institution);
        mapped.setResult(Objects.requireNonNull(mapResult(request, response, institution), "AIS result is required"));
        return mapped;
    }

    protected [=capability.responseName] mapResponseFields(JSONObject institution) {
<#include "response-fields.ftl">
    }

    protected Result mapResult([=capability.requestName] request, ChannelHttpResult response, JSONObject institution) {
        // TODO: Map the institution result to the agreed AIS code and status.
        throw new UnsupportedOperationException("Implement [=capability.method] result mapping");
<#else>
        // TODO: Map fields and apply the agreed platform result-code mapping contract.
        throw new UnsupportedOperationException("Implement [=capability.method] response mapping");
</#if>
    }
}
