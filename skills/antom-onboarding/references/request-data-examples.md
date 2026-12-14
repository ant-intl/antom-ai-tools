# 资料结构与 CLI 请求示例

本指南示意 Agent 如何从当前表单和本地工作资料构造请求；所有值均为虚构或占位符，不能直接作为真实商户资料提交。实际可见性、可编辑性、必填、列表数量、字段类型、币种和可用选项以当前申请返回为准。仅在商户确认且字段允许写入时发送；未展示的已有值由服务端按接口规则保留，不把表单元数据、工作文件或只读值整包上传。

## 1. 读取规则并编排数据

假设查询结果包含：`agentForm.data.basicInformation` 已有公司资料；`fields` 定义 `basicInformation.companyDoingBusinessAs`、`director.individualLegalName` 和 `ubo.individualContactEmail`；`lists` 说明董事、受益人数量约束；`settlementAccount.fields` 提供当前币种银行字段。将点分隔的字段路径按数据层级构造成嵌套对象：

| 返回字段路径 | 保存请求中的位置及类型示例 |
| --- | --- |
| `basicInformation.companyDoingBusinessAs` | `data.basicInformation.companyDoingBusinessAs`：字符串 |
| `basicInformation.companyRegistrationAddress` | `data.basicInformation.companyRegistrationAddress`：地址对象，子字段按当前规则填写 |
| `basicInformation.companyWebsites` | `data.basicInformation.companyWebsites`：网站对象数组，元素结构以当前表单为准 |
| `director.individualLegalName` | `data.director[]` 的 `individualLegalName`：商户确认的 `firstName`、`lastName` 对象 |
| `ubo.individualContactEmail` | `data.ubo[]` 的 `individualContactEmail`：字符串，和同一人员的 `personnelId` 放在同一数组元素 |
| 结算账户模板中的字段编码 | `data.settlementAccount.fields[]`：`code` 与对应的 `value`，币种单独写 `currency` |

查询返回的字段路径不是要求 Agent 手工构造 `schemaData`。保存使用业务数据；不能将 `fields`、`lists`、`missingValues`、`options` 或本地状态传成用户填写值。查询到的姓名可能是服务端格式，写入董事或受益人姓名时使用经商户确认的 `firstName` 和 `lastName`；不要按空格猜测，也不要把整个姓名放进一栏。

## 2. 人员档案和申请关联是两步

`personnel-request.json`：新增人员时不传 ID，姓名的两个组成由商户确认。修改已有人员时，在请求顶层加当前商户已有的 `personnelId`。

```json
{"personnelInfo":{"individualLegalName":{"firstName":"Example","lastName":"Person"}}}
```

```bash
antom onboarding personnel save --input personnel-request.json
```

成功后将返回的 `personnelId` 记录到本地工作文件。若同时是董事和受益人，须有足够依据且经商户确认是同一人，再使用同一标识关联相应角色。创建人员档案不等于已经加入申请。

假设最新申请中唯一的受益人是下标 0 且尚无人员 ID，商户确认是刚保存的人；`ubo-request.json` 可写为：

```json
{"data":{"ubo":[{"personnelId":"<服务端返回的人员ID>","sourceIndex":0,"individualLegalName":{"firstName":"Example","lastName":"Person"},"individualContactEmail":"owner@example.com"}]}}
```

`sourceIndex` 在关联最新查询得到的无 ID 预填行时使用；如果该人已关联则按 `personnelId` 定位，不传 `sourceIndex`。需要保留的其他受益人必须包含在同一 `ubo` 数组。保存前重新查询确认原行、保存后核对 ID 和未更改的预填持股信息；该下标不防并发变化。删除受益人关联时，在完整列表中省略该人，不会因此删除人员档案。

## 3. 保存多类商户确认的资料

以下 `save-request.json` 展示企业、联系方式、董事、受益人、产品及结算账户的组合。它不是固定必填模板：仅当当前申请显示相关字段、允许编辑且商户已确认时才发送；日期和文件等具体格式按当前规则处理。董事 ID 与受益人 ID 必须使用各自的实际返回值；以下占位符不能提交。

```json
{
  "data": {
    "basicInformation": {
      "companyDoingBusinessAs": "Example Shop",
      "companyRegistrationAddress": {"region":"HK","state":"Hong Kong","city":"Hong Kong","detail":"Example Road"},
      "companyWebsites": [{"url":"https://example.com","key":1}]
    },
    "contactInformation": [{"companyCustomerContactPersonCellPhoneNumber":"852-12345678"}],
    "director": [{
      "personnelId":"<董事人员ID>",
      "individualLegalName":{"firstName":"Example","lastName":"Director"},
      "individualDateOfBirth":631152000000,
      "individualResidentialAddress":{"region":"HK","state":"Hong Kong","city":"Hong Kong","detail":"Example Road"},
      "individualIdType":"PASSPORT",
      "individualIdNumber":"<商户确认的证件号码>",
      "individualContactPhoneNumber":"852-12345678",
      "individualContactEmail":"director@example.com"
    }],
    "ubo": [{
      "personnelId":"<受益人人员ID>",
      "individualLegalName":{"firstName":"Example","lastName":"Owner"},
      "individualContactEmail":"owner@example.com"
    }],
    "productsOrServices": {"category":"<当前选项值>","description":"<商户确认的经营描述>"},
    "settlementAccount": {"currency":"HKD","fields":[{"code":"<当前模板字段编码>","value":"<商户确认的值>"}]}
  }
}
```

```bash
antom onboarding save --input save-request.json
```

只修改部分资料时只发送相关字段；角色人员列表一旦出现，必须包含该角色所有需要保留的人员。需要关联无 ID 预填人员时按上一节添加最新 `sourceIndex`。不修改结算账户时省略它，不用空对象替代；不得把空 `data` 当成有效更新。保存后查询申请并核对实际结果，包括人员关联、姓名、被保留的资料和结算账户。不要把示意中的字段视为所有商户必填。

## 4. 查询与提交

从本地工作文件中取得已由商户确认的币种，检查当前 CLI 和商户上下文，再使用：

```bash
antom onboarding retrieve --settlement-currency HKD
```

`HKD` 仅为示例；必须替换为当前商户已确认的币种。查询最新申请，展示商户可理解的资料预览及协议正文或官方全文链接，取得商户明确确认。个人信息默认脱敏，商户明确要求完整值且当前渠道适合时才展示，不直接输出完整响应。将**当前返回且经商户确认的协议对象本身**保存为 `agreement.json`（不是套一层 `onboardAgreement`），再执行：

```bash
antom onboarding submit --agreement-file agreement.json
```

无适用协议时按当前 CLI 帮助处理，不制造协议。提交不包含 `data`、人员列表或结算资料；提交成功后查询实际申请状态，审核中不等于审核通过。处理不明确结果时见 [申请恢复与异常处理](application-recovery.md)。
