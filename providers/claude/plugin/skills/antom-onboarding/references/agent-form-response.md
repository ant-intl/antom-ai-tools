# 如何使用 Antom 返回的 agentForm

使用 `antom onboarding retrieve` 得到申请结果时阅读本文件。以当次实际返回为准；下述字段、值和案例不是其他商户的固定表单。根据服务端返回理解和整理资料；保存、提交及卡资料写入均以相应命令的实际结果为准。

## 1. 先看申请状态，再处理表单

CLI 通常返回业务对象；调试平台可能再包一层 `data` 或将结果序列化在 `context`。先找到同时包含 `onboardStatus`、`agentForm` 的业务对象；不要把外层 RPC 成功当作入驻业务成功，检查业务 `result`。

- `onboardStatus` 是服务端返回的申请状态，原样记录并向商户解释。`APPROVING` 表示审核中，不表示 T1 或开通成功；不要重复创建或提交。能否修改以服务端当前允许的操作及字段权限为准，不能单凭状态或 `editable` 推断审核单一定可以保存。
- 旧响应可能含 `agentForm.status`（例如 `PARTIAL`）；它不是申请状态，不用它覆盖或推断 `onboardStatus`。新版本不依赖这个属性。
- 入驻接口响应不要求调用方持有 `solutionCode` 或 `temporaryId`；商户等级与申请单状态分别查看 `merchantStatus` 和 `onboardStatus`。

## 2. 将业务值与字段说明对应起来

`agentForm.data` 是已有业务值，`agentForm.fields` 是每个字段的解释和规则。两者通过字段路径对应。先保留完整的 `data` 作为当前申请的基础，再根据字段规则核对、回填和修改；不要从 `missingValues` 重建整份表单，也不要丢弃已有但未显示的值。

| 返回项 | Agent 应如何使用 |
| --- | --- |
| `fields` 的 key，如 `basicInformation.companyName` | 对应 `data.basicInformation.companyName`；`label` 是商户可理解的名称，`type` 指示数据类型。 |
| `visible` | 当前字段是否可见。为 `false` 不在常规补录清单主动询问，已有值仍需保留；缺失或 `null` 表示规则未明确，不能推断为 `true` 或 `false`。 |
| `display` | 额外展示控制。`false` 时暂不主动询问，保留现有值；不能把它等同于删除字段。 |
| `editable` | `true` 表示字段规则允许编辑，商户明确提出修改时可纳入修改计划；还要遵守申请状态及服务端写入结果。为 `false`、缺失或 `null` 时不自动覆盖。 |
| `required` | 当前字段是否必填；与可见性、展示控制、所属列表一起判断。`false` 不等于字段不能填写或不能修改；缺失或 `null` 不当作确定结论。 |
| `restriction` | 使用返回的 `options`、长度、数量、格式、文件类型等约束；选项提交 `value`，展示使用 `name`。`optionGlobalKey` 指向全局选项，不自行猜测枚举值，使用服务端提供的选项。 |
| `missingValues` | `missingValues` 是服务端发现的可见必填字段及必填列表数量缺项，不是全部字段清单；空列表只说明该范围内未列出缺项，不代表整单满足提交条件或已达到 T1。 |
| `unmappedData` | 如果返回，保留并标记为未映射的已有数据；不能擅自改写或丢弃，也不能假装它已经纳入可编辑表单。 |
| `defaultedFields` | 如有返回，说明对应数据由服务端按规则默认；与商户资料冲突时展示并请商户选择，遵守字段可编辑性。 |

例如服务端返回：

```json
{
  "fields": {
    "basicInformation.companyName": {
      "label": "合法名称", "type": "STRING",
      "visible": true, "required": true, "editable": true
    }
  },
  "data": {"basicInformation": {"companyName": "Example Limited"}}
}
```

Agent 理解为：已有公司合法名称 `Example Limited`；这是当前可见、必填且字段规则允许修改的文本项。展示已有值供商户核对；商户提出修改时，还需看当前申请是否允许更新。不要因为该字段必填就再次要求商户从头填写。

## 3. 人员列表与一人多身份

`data.director`、`data.ubo`、`data.contactInformation` 等可能是数组。`fields.director.individualLegalName` 是每名董事共用的字段规则，对应 `data.director[0].individualLegalName`、`data.director[1].individualLegalName` 等；每个数组元素是一人或一条记录，不把多人资料合并。

`lists` 说明每个列表的 `visible`、`required`、`minCount`、`maxCount` 和 `existingCount`。结合整个列表的适用性判断：例如 `required: false, minCount: 1, existingCount: 0` 不能简单推断为现在一定缺一人；`visible: false` 的列表不主动补录。已有人数大于零时先利用已存在的人员。

`agentForm.options.personnelOptions` 是可选人员档案，并不等于已关联人员；以 `data` 中的 `personnelId` 区分。新增或修改人员先调用人员保存能力，再提交需要保留的该角色完整列表；列表省略表示不修改，列表中省略某人表示解除该角色的申请关联，不删除人员档案或其他角色。不要凭姓名或数组位置猜测同一人。 Autofill 预填行尚无 ID 时，由商户确认同一人；保存人员档案后，按 [预填人员关联](form-filling-walkthrough.md#autofill-预填人员关联) 显式传入最近查询结果的 `sourceIndex`，不要凭姓名自动匹配。

仅根据当前实际字段要求询问董事、股东和持股；`owner=true` 不等于已确认达到 25%，也不能推出具体比例。不要在获取 Antom 表单前提前追问这些资料。

### 姓名与香港地址的已知组件约束

董事和 UBO 的 `individualLegalName` 对应前端分开的两个输入框。保存使用商户确认的 `{"firstName":"…","lastName":"…"}`；当前服务端将其转换为下划线连接的组件值。已有完整姓名无法确认组成时，请商户确认，不根据空格或逗号猜测拆分。保存后查询并核对结果。

已知香港场景下，注册地址、运营地址和董事居住地址的组件会校验 `region`、`detail`、`city` 和 `state`；具体字段与要求仍以当前表单和服务端验证为准，勿将所有地址子项视为必填。

### 持股说明交互映射

- `data.moduleExtension.isAtLeast25PercentOwner` 对应“该董事直接或间接持有或控制公司 25% 或以上股权或表决权”，该项在当前截图场景可稍后提供。只有商户明确确认才写布尔值，未知或暂缓不当作 `false`。
- 当它为 `true` 时，询问是否有**其他个人**达到同一门槛，将商户确认的“是／否”分别写入 `data.moduleExtension.hasUbo: true/false`。在该联动条件下后续问题为必填，但允许暂存未完成的草稿；提交是否可行以服务端规则和校验为准。
- 前一项为 `false` 或未知时不追问后续问题；不把旧答案作为当前确认，也不自行断言既有服务端值已清除。选择“是”后按实际人员列表规则继续，不虚构字段。若当前下行规则与兜底规则不一致，按实际下行及服务端校验处理并提示。

## 4. 结算账户

`displayCardTemplate: true` 时，处理 `agentForm.settlementAccount`，它不是 `agentForm.data` 中的普通字段。`status: AVAILABLE` 表示卡模板可用；逐项依据 `fields` 的 `code`、`label`、`value`、`required`、`editable`、`valueRule` 核对。`missingValues` 为空只表明该模块的检查未列出缺项。

已有账号等敏感信息在对话里只展示必要的脱敏摘要。商户要求修改时，先查看相应字段的 `editable`；只收集实际缺少或需要修改的项目。币种由商户从 `prepare` 选项确认并在查询时传入；`REGION_UNAVAILABLE` 表示服务端未取得商户地区，`REGION_MISMATCH` 表示已保存账户地区与当前商户地区不一致；这两种情况都应暂停处理并核实，不能自行覆盖。`TEMPLATE_UNAVAILABLE` 或状态未知时不能假设账户资料已满足要求。结算资料以当前 CLI 和服务端实际执行结果确认，不预先承诺保存或提交成功。具体模板状态、币种恢复和写入示例见 [结算账户处理](settlement-account.md)。

## 5. 合并来源并生成上行工作数据

对于当前表单允许修改且业务含义匹配的字段，使用商户提供、自动反填或经授权取得的资料作为候选；不同来源与已有值冲突时集中展示差异，按商户明确选择处理。商户明确修改的值不能被自动来源静默覆盖。未出现在当前表单的来源信息保留为候选，不强塞进请求。

按 [本地工作文件](local-workspace.md) 保存已确认资料、候选项、币种和人员标识，并保留必要的申请基线；只修改商户确认的值，其他已有数据保留。工作文件包含状态和来源，不直接作为 CLI 请求；保存时按 [资料与请求示例](request-data-examples.md) 单独生成业务请求。保存请求中的 `data` 沿用该业务数据结构；需要修改结算账户时写入 `data.settlementAccount`，不修改时省略该字段；提交时传已确认的协议，不再次上传 `data` 或结算账户。不把 `fields`、`lists`、内部来源记录作为商户填写值上传。不得让 Agent 构造门户的 `schema` 或 `schemaData`。

以服务端实际结果确认保存或提交；本地工作数据不代表操作已完成。

## 6. 商户看到什么

先简短说明已查询申请，再按公司、经营、人员和结算资料汇总：已有内容、可带出的候选、需要商户核对或补充的项目。证件号、出生日期、地址、电话、邮箱和银行账号默认脱敏，仅展示核对所需信息；商户明确要求完整值且当前渠道适合时才展示。不要输出完整 KYC 响应或无关人员资料。对可读取的已有值，不因为它没出现在 `missingValues` 里就忽略，也不因其是必填就重复索取。将相关问题合并提问，商户只想修改某项时定位那一项；按现有权限和申请状态处理。内部字段路径、规则 JSON 和接口名只在商户要求技术细节时展示。

完整的字段限制解释、人员与结算卡示例，以及从查询到保存和提交的步骤见 [从申请表单到保存和提交](form-filling-walkthrough.md)。
