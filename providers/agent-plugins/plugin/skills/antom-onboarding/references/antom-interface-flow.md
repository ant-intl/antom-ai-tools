# Antom CLI 入驻操作指南

先按主 Skill 取得同意，使用 `antom whoami` 确认身份，并检查实际 CLI 的子命令帮助。根据当前 CLI 的帮助和服务返回使用下述命令；如果当前环境没有对应命令或能力，说明现状，不伪造成功。

| 命令 | 作用 |
| --- | --- |
| `antom merchant retrieve` | 查询当前认证商户入驻等级 `merchantStatus`。 |
| `antom onboarding prepare` | 检查入驻准入，获取 `companyTypeOptions` 和 `settlementCurrencyOptions`。 |
| `antom onboarding autofill --registration-no <number>` | 按商户确认的香港登记号码获取企业资料候选。 |
| `antom onboarding create --company-type <type> --settlement-currency <currency> [--registration-no <number>]` | 创建申请，返回申请和选定币种的表单；使用登记号码反填时传入商户确认的同一号码。 |
| `antom onboarding retrieve --settlement-currency <currency>` | 查询当前申请、协议和指定币种的 `agentForm`。 |
| `antom onboarding personnel save --input <file>` | 新增或修改人员档案，返回 `personnelId`。 |
| `antom onboarding save --input <file>` | 暂存经确认的业务资料和可选结算账户。 |
| `antom onboarding submit --agreement-file <file>` | 商户确认协议后提交已保存申请；无适用协议时根据实际 CLI 帮助不传协议文件。 |

入驻业务请求不要求商户传 `solutionCode` 或 `temporaryId`。入驻等级 `merchantStatus` 与 入驻申请流转状态 `onboardStatus` 是不同状态；`prepare` 返回的可选结算币种不是已保存币种。

## 操作顺序

1. 确认商户，查询等级并运行 `prepare`。展示服务端可用主体类型和币种，由商户选择；选项不可用则停止依赖该选项的操作。
2. 已有申请用已知、商户确认的币种 `retrieve`；新申请确认主体类型和币种后 `create`。商户确认使用登记号码反填时，创建申请仍要显式通过 `--registration-no` 传入同一号码，不假定服务端自动沿用。若忘记之前币种，不要自行将默认币种当成已保存币种；目前缺少直接获取已保存币种的对客路径，先请商户确认或暂停恢复。
3. 使用 `agentForm` 的 `data`、`fields`、`lists`、`options`、`missingValues` 和 `settlementAccount`，结合商户确认准备资料。Stripe 是可选资料来源，仅经商户选择和授权后读取。
4. 按需保存人员档案，得到人员 ID 后，再向 `saveDraft` 提交该角色的完整关联列表。没有提交的角色列表保持原状；传完整列表中删除某人表示解除该角色关联，并不表示删除人员档案或其他角色。列表约束以当前表单和真实服务端行为为准。
5. 按需保存资料。示意结构：

   ```json
   {"data":{"basicInformation":{"companyDoingBusinessAs":"<商户确认的值>"},"settlementAccount":{"currency":"HKD","fields":[{"code":"<模板字段编码>","value":"<商户确认的值>"}]}}}
   ```

   不修改结算账户时省略 `data.settlementAccount`，不能用空对象代替。只提供本次修改，人员列表按完整列表提交。
6. 保存后重新查询核对；从当前申请返回的 `onboardAgreement` 展示适用协议并取得明确确认。传给 `--agreement-file` 的文件包含协议对象本身；不重新发送入驻资料。商户明确确认最终预览后提交，随后查询申请状态。
7. 创建、保存、人员保存或提交结果未知时先查询实际状态。创建查询到无申请不代表原请求已结束；不能确认原请求结束且重试安全时暂停，不自动重试。提交后一次查询仍为暂存也不能证明提交已结束。新增人员结果未知且未取得 `personnelId` 时查询申请和人员选项；若无法唯一确定本次新增记录，暂停排查，不凭同名或位置猜测，也不自动重复新增。

当前服务端不提供确认快照版本校验；确认后其他入口修改资料，可能使实际提交内容不同。不要向商户承诺跨入口强一致。提交成功只表示受理，不代表审核通过或达到特定等级。临时资料按运行环境与商户要求处理，不记录凭据。
