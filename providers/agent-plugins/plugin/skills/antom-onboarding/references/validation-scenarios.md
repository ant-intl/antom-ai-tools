# 验证样例与场景

以下为虚构、脱敏的结构示例和验证场景，不是可提交的商户资料，也不是线上接口保证。运行任何写操作必须使用隔离测试环境及已授权测试商户；本文件本身不会调用 CLI 或接口。字段和选项以当前返回为准。

## 样例：查询申请后的业务对象

```json
{
  "result":{"resultStatus":"S","resultCode":"SUCCESS","resultMessage":"success"},
  "onboardStatus":"TEMPORARY",
  "agentForm":{
    "data":{"ubo":[{"individualLegalName":"<已脱敏姓名>","individualShareholdingRatio":"100.0"}]},
    "fields":{"ubo.individualLegalName":{"visible":true,"editable":true,"required":true}},
    "lists":{"ubo":{"visible":true,"required":false,"minCount":0,"maxCount":4,"existingCount":1}},
    "missingValues":[],
    "settlementAccount":{"currency":"HKD","status":"AVAILABLE","fields":[],"missingValues":[]}
  },
  "onboardAgreement":{"authorizationConfirm":{"type":"check","message":"<确认文案>"},"lawAttachmentList":[]}
}
```

该样例中人员没有 ID、姓名和协议为占位值，不能用于真实保存或提交；空模板字段不证明账户完整。实际协议须使用当前申请返回并经商户确认的完整对象。

## 场景与预期

| 场景 | 操作及预期 | 证据与范围 |
| --- | --- | --- |
| 保留和移除人员 | 已关联 A、B 时保存 `[A]`：A 仍关联，B 解除该角色关联；省略角色不改变该角色。 | 服务端 `OnboardingPersonnelLinksTest.retainsSavedIndexWhenRemovingAnotherPerson` 覆盖人员定位；完整角色行为还应以目标部署回读为准。 |
| 关联预填人员 | 最新查询的无 ID 预填行在 0；保存人员取得 ID 后以 `sourceIndex: 0` 关联，回读 ID 与原持股比例；无 ID、已关联或错误下标不得静默关联。 | 服务端 `OnboardingPersonnelLinksTest.bindsUnlinkedPrefillAndDoesNotForwardSourceIndex` 与 `AgentOnboardingWriteConverterTest.keepsPrefillRatioWhenLinkingPersonnel`。 |
| 姓名分栏 | 董事或受益人姓名使用商户确认的 `firstName`、`lastName`，保存后回读；不得把全名写入一个姓名框。 | 服务端 `AgentOnboardingWriteConverterTest.savesExplicitDirectorNamePartsInPortalFormat` 和 `savesExplicitUboNamePartsWithoutChangingDirector`。 |
| 协议对象 | 从当前申请获取完整协议；CLI 的 `--agreement-file` 文件内容是协议对象本身。协议缺失或改变时不应按旧协议提交。 | CLI 本地 `makeFormCommand` 将协议文件包装为 `onboardAgreement`；服务端 `SubmitHandlerTest.missingOrChangedAgreementCannotSubmit`。 |
| 中断与币种 | 已有申请但币种不明时暂停恢复和创建；本地记录仅在商户、环境和申请匹配并确认后使用。 | Skill 行为要求；跨设备、文件丢失及多币种恢复不因本地记录而解决。 |
| 隐私和本地文件 | 预览默认脱敏；未获得落盘认可或无法建立私有访问控制时不落敏感数据，无法安全生成 CLI 所需文件则暂停。 | Skill 行为要求；应在实际运行环境验证权限与交互。 |

代码来源为本次工作的服务端和 CLI 本地实现；此前针对服务端相关定向用例运行过测试，但本文件新增或修改时并未因此重新执行测试。中国香港公司与 HKD 的天戈业务回调曾完成创建、人员保存、草稿回读、提交及审核中状态验证；这不等同于对客网关或真实 CLI 端到端通过。实际评测时记录被测 CLI 版本、服务端部署版本、环境、脱敏结果和日期，不从示例推断其他币种或主体均已通过。
