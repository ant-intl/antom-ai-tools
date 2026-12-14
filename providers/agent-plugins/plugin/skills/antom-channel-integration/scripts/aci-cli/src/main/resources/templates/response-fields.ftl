<#macro writeResponseField row index source indent indexedPath="">
<#if indexedPath?has_content>
[=indent][=row.javaType] value[=index] = ([=row.javaType]) FieldMappings.toAis([=source], "[=row.institutionField]",
[=indent]        "[=row.type]", [=row.required?c], "[=row.javaType]", [=indexedPath]);
<#else>
[=indent][=row.javaType] value[=index] = ([=row.javaType]) FieldMappings.toAis([=source], "[=row.institutionField]",
[=indent]        "[=row.type]", [=row.required?c], "[=row.javaType]");
</#if>
[=indent]if (value[=index] != null) {
<#list row.parents as parent>
[=indent]    if ([=parent.getter] == null) {
[=indent]        [=parent.setter](new [=parent.className]());
[=indent]    }
</#list>
[=indent]    [=row.setter](value[=index]);
[=indent]}
</#macro>
        [=capability.responseName] mapped = new [=capability.responseName]();
<#list mappingPlan.response.scalars as row>
<@writeResponseField row=row index=row?index source="institution" indent="        "/>
</#list>
<#list mappingPlan.response.arrays as pair>
        {
            List<?> sourceList = FieldMappings.readInstitutionArray(institution, "[=pair.institutionPath]", [=pair.required?c]);
            if (sourceList != null) {
                List<[=pair.elementClass]> mappedList = new ArrayList<>(sourceList.size());
                int index = 0;
                for (Object item : sourceList) {
                    String sourcePath = "[=pair.institutionPath][" + index++ + "]";
                    JSONObject sourceElement = FieldMappings.requireInstitutionElement(item, sourcePath);
                    [=pair.elementClass] mappedElement = new [=pair.elementClass]();
<#list pair.rows as row>
<@writeResponseField row=row index=("Array" + row?index?c) source="sourceElement" indent="                    " indexedPath=('sourcePath + ".' + row.institutionField + '"')/>
</#list>
                    mappedList.add(mappedElement);
                }
<#list pair.parents as parent>
                if ([=parent.getter] == null) {
                    [=parent.setter](new [=parent.className]());
                }
</#list>
                [=pair.setter](mappedList);
            }
        }
</#list>
        return mapped;
