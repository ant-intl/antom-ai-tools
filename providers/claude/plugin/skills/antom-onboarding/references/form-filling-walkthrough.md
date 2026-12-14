# 从申请表单到保存和提交

以下展示入驻资料的业务数据结构；字段、人员约束及账户模板以当前商户实际响应为准。本地记录和恢复见 [本地工作文件](local-workspace.md)，字段组合及 CLI 文件见 [资料与请求示例](request-data-examples.md)。命令不可用或操作结果无法确认时，不要声称已保存。

1. `prepare` 返回主体类型和币种选项，由商户确认。创建或查询申请时传入所选币种，读取 `merchantStatus`、`onboardStatus`、`onboardAgreement`、`agentForm`。无需商户提供 `solutionCode` 或 `temporaryId`。
2. 结合 `agentForm.data` 已有值、`fields` 字段规则、`lists` 人数约束、`options` 选项和 `missingValues` 整理资料。缺项为空不表示全部业务与格式校验通过。冲突由商户确认，不覆盖只读字段。
3. 新增或修改人员时，先用 `onboarding personnel save --input <file>` 保存档案。示意请求：

   ```json
   {"personnelInfo":{"individualLegalName":{"firstName":"<商户确认的名>","lastName":"<商户确认的姓>"}}}
   ```

   董事和 UBO 姓名使用商户确认的 `firstName`、`lastName` 两个部分；不得把完整姓名直接放在一个姓名栏，也不按空格猜测拆分。服务端按当前契约转换为前端组件使用的下划线连接格式。更新已有档案须携带当前商户的 `personnelId`；返回的 `personnelId` 用于关联申请。档案保存成功不代表申请已关联。
4. 调用 `onboarding save --input <file>` 时，按当前表单填写本次更新。人员列表一旦传入就是该角色的完整列表，要包含所有需要保留的人员：

   ```json
   {"data":{"ubo":[{"personnelId":"<人员A的ID>","individualLegalName":{"firstName":"<姓名A的名>","lastName":"<姓名A的姓>"}},{"personnelId":"<人员B的ID>","individualLegalName":{"firstName":"<姓名B的名>","lastName":"<姓名B的姓>"}}]}}
   ```

   若确认解除 B 的 UBO 关联，提交仅含 A 的完整列表；B 的档案及其他角色不因此删除。省略 `ubo` 表示不改 UBO；传空数组表示清空该角色关联，能否清空受当前表单约束。已保存人员、未知 ID 和重复 ID 应由服务端校验。
5. 结算模板来自 `agentForm.settlementAccount`。仅当需修改结算账户时，将商户确认的币种和模板字段放入 `data.settlementAccount`：

   ```json
   {"data":{"settlementAccount":{"currency":"HKD","fields":[{"code":"<模板字段编码>","value":"<商户确认的值>"}]}}}
   ```

   不修改结算账户就省略它；空对象不是清空指令。保存非结算资料后重新查询，确认已有结算账户仍存在；如保存后丢失或无法确认，停止后续写入并排查。`data: {}` 不是有效更新。银行地区由服务端确定，完整账号不能用尾号推断。
6. 保存后重新查询，核对已保存资料和协议；向商户完整展示适用协议或官方链接及最终预览，明确确认后提交。提交只传当前确认的协议，不再发送资料。提交成功不代表审核通过；结果未知先查状态，不盲目重复。

## Autofill 预填人员关联

1. 查询当前申请，在 `agentForm.data.ubo`、`director` 或 `authorizedPerson` 中定位尚无 `personnelId` 的预填人员，记录该角色列表的从 0 开始下标；向商户确认是同一人，不凭姓名自动匹配。
2. 用 `savePersonnel` 保存商户确认的人员档案，取得新 `personnelId`。人员档案保存成功不等于已关联申请。
3. 调用 `saveDraft` 时，提交该角色需保留人员的**完整列表**；为该预填人员同时传入新 `personnelId` 和 `sourceIndex`。例如原预填 UBO 在第 0 项：

   ```json
   {"data":{"ubo":[{"personnelId":"<新人员ID>","sourceIndex":0,"individualLegalName":{"firstName":"<商户确认的名>","lastName":"<商户确认的姓>"},"individualContactEmail":"<商户确认的邮箱>"}]}}
   ```

   `sourceIndex` 只用于这次显式关联，不是人员身份或持久化业务字段。服务端会校验人员归属、目标行存在且无人员 ID，并保留该行未修改字段（如 Autofill 的持股比例）；不要为覆盖只读字段主动提交新值。
4. 已关联人员后续按 `personnelId` 识别，不再传 `sourceIndex`。新增加的其他人员不传 `sourceIndex`，不能继承预填人员的值；移除人员时从完整列表中省略。未传角色列表不修改该角色，空列表是否允许由表单约束决定。
5. 保存后查询申请，核对人员 ID、姓名、邮箱和原有持股比例是否属于同一人；检查列表没有空洞、多人资料未串用。保存结果未知时先查询实际状态，不能盲目重试。

当前流程没有草稿版本或并发校验；`sourceIndex` 必须取自最近一次查询，保存前重新查询确认并避免并行修改。其他入口修改人员列表后，下标可能指向另一条预填行；若无法确认同一人，应暂停关联。

当前流程没有申请快照版本校验，确认后其他入口改动仍可能改变最终提交内容；不能承诺多端强一致。
