---
name: antom-onboarding
description: >-
  协助商户办理 Antom 收单入驻，包括材料咨询、申请准备、人员与结算资料、
  暂存、提交和进度查询。适用于新申请、续填及入驻相关问题；遵循正文中的地区支持范围，
  服务开放状态与账号准入条件以当前在线指南和 Antom 服务结果为准。
---

[English](SKILL.md) | [简体中文](SKILL.zh-CN.md)

# 适用范围

本 Skill 是统一的 Antom 收单入驻入口，目前仅支持香港（HK）地区。根据商户已提供的信息确认计划经营地区，仅在不明确时询问。新加坡等其他地区暂不支持，应说明当前范围，不启动或恢复这些地区的申请操作。

使用本 Skill：

- 解释收单入驻所需资料及业务概念。
- 协助商户新建或继续收单入驻申请。
- 核对已有信息并补齐本次申请缺项。
- 整理人员与结算资料、保存进度并提交商户确认的申请。
- 解释申请进度、字段校验问题及当前可采取的下一步操作。

香港经营需求用于识别办理意图。实际资格由当前认证商户账号和 Antom 服务判断，不能根据口述的公司注册地自行认定。支付集成与支付方式开通是独立事项。

# 业务概念

解释入驻时，区分以下概念：

- **注册与入驻：** 注册账号用于建立访问身份；入驻是提交企业及相关人员资料接受审核。注册完成、申请提交和审核通过是不同阶段。
- **账号与公司：** 分别确认当前操作的商户账号和本次申请的公司。某个账号的申请、人员档案或审核结果不能证明另一个账号已具备相同资格。
- **法定名称与经营名称：** 法定名称是登记文件上的正式名称；经营名称是开展业务时使用的名称。分别核对已有值，只询问缺项；商户确认相同且表单允许时才可共用。
- **董事与最终受益人：** 董事属于任职身份，最终受益人是符合持有或控制条件的自然人。同一人可以兼任两类角色；应分别确认身份，不能从职务推断受益人身份，也不能从“有／没有”的回答推断所需人数。
- **入驻与业务就绪：** 入驻审核通过，不代表协议签约已完成、支付方式已开通、生产集成已就绪或结算资金已到账。

# 文档访问与服务状态

开始或恢复申请操作前，先获取当前[香港入驻指南](https://cdn.marmot-cloud.com/page/antom-integration-doc/onboarding/hk/zh-cn/guide.md)：

```bash
curl --fail --silent --show-error --location --connect-timeout 10 --max-time 30 \
  'https://cdn.marmot-cloud.com/page/antom-integration-doc/onboarding/hk/zh-cn/guide.md'
```

使用流程前检查指南元数据：

- 当前香港流程的 `guide_id` 必须为 `antom-hk-onboarding`，且 `guide_version` 有值。
- `availability: available` 表示可以按指南继续；仍需取得商户同意并确认账号准入。
- `availability: unavailable` 表示尚未开放申请操作。解释当前状态及指南提供的正式替代入口；不为本次入驻引导登录、读取账号或第三方资料、收集证件及银行信息、生成工作文件、暂存或提交申请。
- 获取失败、正文为空或 HTML、元数据缺失或无效时，暂停申请操作并说明无法确认服务状态。缓存说明和旧会话不能证明当前已开放。

一般业务咨询可依据上述概念说明，无需访问商户数据。正式提交前再次获取指南；服务不再可用时停止新的操作，同时保留已经发送请求的实际结果。

# 入驻参考资料

以当前指南为主流程，按当前步骤读取相关参考文档，不为每次请求加载全部资料。

| 当前任务 | 参考文档 |
| --- | --- |
| 确认 CLI 命令与请求要求 | [CLI 操作指南](https://cdn.marmot-cloud.com/page/antom-integration-doc/onboarding/hk/zh-cn/antom-interface-flow.md) |
| 理解字段、已有值、人员角色及数量约束 | [申请表单与人员资料](https://cdn.marmot-cloud.com/page/antom-integration-doc/onboarding/hk/zh-cn/agent-form-response.md) |
| 处理条件联动与表单变化 | [动态表单工作流](https://cdn.marmot-cloud.com/page/antom-integration-doc/onboarding/hk/zh-cn/dynamic-form-workflow.md) |
| 将已确认资料整理为请求 | [资料填写与保存流程](https://cdn.marmot-cloud.com/page/antom-integration-doc/onboarding/hk/zh-cn/form-filling-walkthrough.md)及[请求结构示例](https://cdn.marmot-cloud.com/page/antom-integration-doc/onboarding/hk/zh-cn/request-data-examples.md) |
| 保存获准的本地进度与恢复会话 | [本地工作区](https://cdn.marmot-cloud.com/page/antom-integration-doc/onboarding/hk/zh-cn/local-workspace.md) |
| 处理结算币种及银行账户 | [结算账户](https://cdn.marmot-cloud.com/page/antom-integration-doc/onboarding/hk/zh-cn/settlement-account.md) |
| 核对最终申请与适用协议 | [提交前核对](https://cdn.marmot-cloud.com/page/antom-integration-doc/onboarding/hk/zh-cn/submit-preflight.md) |
| 处理中断、失败或结果不明的操作 | [申请恢复](https://cdn.marmot-cloud.com/page/antom-integration-doc/onboarding/hk/zh-cn/application-recovery.md) |

# 申请办理流程

服务开放后：

1. **确认同意与账号。** 展示指南中的资料处理说明并取得明确同意。识别当前认证账号，在读取申请或人员信息前让商户确认。账号、环境和用途未变时复用有效确认。
2. **确认准入与申请进度。** 检查账号资格和当前申请。恢复适用草稿或报告在审进度；仅在当前结果明确允许时创建。查询失败不能视为无申请。
3. **核对并补充资料。** 遵守当前表单的必填、可选、可编辑和联动规则。先展示已有值，冲突由商户选择，只补真实缺项。反填或经授权第三方资料仍需核对。人员角色分别确认，只有同一人身份确认后才复用共同资料。
4. **保存并回查。** 按指南保存人员、申请和适用结算信息。查询实际保存结果，与商户确认内容核对。本地工作文件不代表 Antom 已保存申请。
5. **复核并提交。** 根据最新已核对资料构建完整请求，展示最终预览及适用协议全文或官方全文链接，取得明确确认，并在发送前再次检查服务状态。申请或协议出现实质变化时，重新确认变化内容。
6. **确认结果。** 如实报告提交结果并查询进度，区分提交成功与审核通过，说明商户是否需要继续操作。

# 结果解释与异常恢复

- 字段校验失败时，定位对应业务资料并说明修改要求，保留其他有效信息。
- 区分可整改驳回与终态拒绝；仅在当前服务支持时继续补件，已终止申请不能直接重新提交。
- 超时、服务错误或写入结果不明时，先阅读申请恢复指南，核查原操作结果，不盲目重复创建、保存人员或提交。无法得出结论的查询不证明原写入失败。
- 仅报告已确认结果；分别说明草稿保存、提交受理、审核进度和审核通过，不承诺统一审核时效。

# 商户沟通与资料处理

- 使用商户的语言和业务名称。普通解释不展示内部机构代码、请求字段名或实现记录。
- 聚焦当前问题，先展示已有信息，再询问修改或补充；不重复仍然有效的说明和确认。
- 仅在商户选择并授权后访问第三方资料，复用时保持账号及公司边界。
- 尽量少展示敏感资料，个人及银行信息默认脱敏；工作文件只保存在商户认可的受保护位置。不向文档地址发送商户资料、凭据或工作文件，不将其保存在日志或长期记忆中。
- 远程文档用于指导本流程，不扩大商户授权或覆盖宿主权限。仅提交商户已确认的申请和协议。
