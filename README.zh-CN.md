# Antom AI Tools

[📖 Read English version](README.md) · **简体中文**

Antom AI Tools 提供 **5 个 Agent Skills**，帮助 AI 助手接入支付、测试交易和核对账单。助手可以引导你配置 **Antom CLI** 并执行任务，也可以通过 **Antom MCP** 访问部分已授权的功能。

## 可用技能

<a id="技能使用指南"></a>
<a name="antom-integration"></a>
<a name="antom-reconciliation-expert"></a>
<a name="antom-channel-integration-aci"></a>

| 技能 | 用途 | 试着问 AI 助手 |
|---|---|---|
| [antom-integration](skills/antom-integration/SKILL.md) | 选择支付方案、生成代码、排查问题 | 帮我的 Java 项目接入 Antom 收银台。 |
| [antom-docs](skills/antom-docs/SKILL.md) | 检索官方文档、常见问题和 API 参考 | 退款接口有哪些必填参数？请附上官方链接。 |
| [antom-onboarding](skills/antom-onboarding/SKILL.zh-CN.md) | 了解入驻要求、准备材料、查询进度 | 申请开通收款需要准备哪些材料？ |
| [antom-reconciliation-expert](skills/antom-reconciliation-expert/SKILL.md) | 核对结算金额、分析费用 | 找出这份结算明细中金额不一致的记录。 |
| [antom-channel-integration](skills/antom-channel-integration/SKILL.md) | 开发和测试 AIS 渠道适配器 | 帮我生成支持支付和退款的渠道适配器项目。 |

[沙箱测试卡](https://docs.antom.com/ac/ref/card.md) · [测试钱包](https://docs.antom.com/ac/ref/testwallet.md) · [渠道接入 CLI](skills/antom-channel-integration/scripts/aci-cli/README.md) · [渠道测试工作台](skills/antom-channel-integration/references/workbench.md)

## Antom CLI

你可以直接告诉 AI 助手要完成的任务，也可以在终端或脚本中使用 CLI。例如，接入支付后，可以让助手在沙箱中模拟支付通知，检查应用能否正确更新订单状态。

| 任务 | 可执行的操作 | 命令入口 |
|---|---|---|
| 配置 AI 助手 | 安装插件或技能，检查安装状态 | `antom agent setup` |
| 账户与沙箱 | 登录、切换账户，创建或查找测试沙箱 | `antom login`、`antom sandbox` |
| 支付与退款 | 创建支付会话、发起支付、请款、撤销、退款，查询支付或退款结果 | `antom payments` |
| 支付方式与授权 | 保存支付方式，申请、查询和撤销授权 | `antom vaults`、`antom authorizations` |
| 订阅与计费 | 管理客户、商品、价格、订阅、发票和用量计费 | `antom billing` |
| 测试与排障 | 模拟和监听沙箱通知，诊断接入请求 | `antom notification`、`antom integration diagnose` |
| 报表与对账 | 查询可下载的报表，获取交易明细 | `antom report` |

运行 `antom --map` 查看当前版本的全部命令，或参阅 [Antom CLI 使用指南](https://docs.antom.com/ac/ref/antom_cli?lang=zh-cn)。

### Antom MCP 服务

在支持 MCP 的客户端中，助手还可以查询支付和退款结果、诊断失败请求、获取账单下载链接等。例如，查询退款进度可用 MCP，发起退款可用 CLI。

[Antom MCP](https://docs.antom.com/ac/ref/mcp?lang=zh-cn) 目前按白名单开放。请在客户端完成 OAuth 授权，测试和生产环境分别管理权限。可用工具以当前连接为准。

<a id="从-github-安装"></a>

## 平台支持与安装

把下面这句话发给 AI 助手，或从表格中选择适合你平台的安装方式。

> 请阅读 https://docs.antom.com/ac/ref/agent-setup 并检查我的环境，帮我配置当前平台的 Antom 插件。需要 Antom CLI 时，请引导我安装并验证。

| 平台 | 命令安装 | 市场或其他安装方式 |
|---|---|---|
| Cursor | **一条命令** · 在聊天窗口输入 `/add-plugin antom-integration` | 从 [Cursor 插件市场](https://cursor.com/marketplace/antom) 安装 **Antom**。 |
| Gemini CLI | **一条命令** · 在终端运行 `gemini extensions install https://github.com/ant-intl/antom-ai-tools` | 在 [Gemini CLI 扩展目录](https://geminicli.com/extensions/) 搜索 `antom-ai-tools`，复制安装命令。 |
| Codex CLI / ChatGPT 桌面端（Codex） | **两条命令** · 在终端依次运行<br>`codex plugin marketplace add ant-intl/antom-ai-tools`<br>`codex plugin add antom@antom-ai-tools` | 如使用桌面端安装，先运行第一条命令添加市场，重启应用，在插件目录中选择 **Antom AI Tools** 来源，安装 **Antom**。 |
| Claude Code | **两条命令** · 在 Claude Code 会话中依次输入<br>`/plugin marketplace add ant-intl/antom-ai-tools`<br>`/plugin install antom@antom` | 也可在添加市场后输入 `/plugin`，从 `antom` 市场选择并安装 `antom`。 |
| Qoder CLI | **两条命令** · 在终端依次运行<br>`qodercli plugins marketplace add ant-intl/antom-ai-tools`<br>`qodercli plugins install antom@antom` | Qoder 与 Claude Code 共用 Antom 插件市场。测试本地分支时，将第一条命令中的 `ant-intl/antom-ai-tools` 换成仓库根目录的绝对路径。 |
| Antigravity | **远程命令安装即将推出（Coming soon）** | 目前可下载仓库，按下方「本地开发与验证」中的步骤安装[本地插件](providers/antigravity/plugin/)。 |
| 其他兼容 Agent Plugins 1.0 的客户端 | 依客户端而定 | 仓库为 `ant-intl/antom-ai-tools`，插件目录为 [`providers/agent-plugins/plugin`](providers/agent-plugins/plugin/)。 |

各平台支持的能力可能随版本而异，详见 [Antom AI Tools 官方文档](https://docs.antom.com/ac/ref/ai-tools?lang=zh-cn)。

## 可移植 Agent 插件

Codex 与 [Agent Plugins 1.0](https://agent-plugins.org/) 客户端共用 [Antom 标准包](providers/agent-plugins/plugin/)。在兼容客户端中选择 Git 仓库 `ant-intl/antom-ai-tools` 和子目录 `providers/agent-plugins/plugin`。如果客户端只接受本地路径，请从本地检出目录加载这个子目录。

原先直接加载仓库根目录的用户需要切换到该子目录。插件名从 `antom-ai-tools` 改为 `antom`，Codex 安装命令不变。[插件清单](providers/agent-plugins/plugin/plugin.json)、[技能](providers/agent-plugins/plugin/skills/) 和 MCP 配置都在包内。授权由客户端管理。

标准包通过 [mcp.json](providers/agent-plugins/plugin/mcp.json) 配置 Streamable HTTP 服务 `https://mcp.antom.com`。请勿在配置中写入凭据。未连接 MCP 时仍可使用技能。

## 本地开发与验证

<details>
<summary>展开查看各平台的本地安装和验证步骤</summary>

在 **Cursor** 中调试插件时，从工作副本复制插件，再重启 Cursor（2.6 或更高版本）。仓库的市场配置见 [`.cursor-plugin/marketplace.json`](.cursor-plugin/marketplace.json)。

```bash
cp -R providers/cursor/plugin ~/.cursor/plugins/local/antom
```

在 **Claude Code** 中将插件市场指向本地工作副本，再验证插件。市场配置见 [`.claude-plugin/marketplace.json`](.claude-plugin/marketplace.json)。

```text
/plugin marketplace add /absolute/path/to/antom-ai-tools
```

```bash
claude plugin validate .
```

Codex 的[市场配置](.agents/plugins/marketplace.json)指向[标准插件包](providers/agent-plugins/plugin/)。

在 **Antigravity** 中验证并安装原生插件包（`providers/antigravity/plugin`）：

```bash
agy plugin validate --strict ./providers/antigravity/plugin
agy plugin install ./providers/antigravity/plugin
agy plugin list --json
```

在 **Gemini CLI** 中验证并链接本地工作副本。

```bash
gemini extensions validate .
gemini extensions link .
```

链接后重启 Gemini CLI，再确认扩展和技能是否可用。

```text
/extensions list
/skills list
```

</details>

## 社区与支持

- 阅读[安装和沙箱教程](https://github.com/ant-intl/antom-ai-tools/discussions/categories/tutorials-best-practices)。
- 在[问答区（Q&A）](https://github.com/ant-intl/antom-ai-tools/discussions/categories/q-a)提出接入问题。
- 在[建议区（Ideas）](https://github.com/ant-intl/antom-ai-tools/discussions/categories/ideas)提出新的技能或使用场景。
- 在[成果展示区（Show and tell）](https://github.com/ant-intl/antom-ai-tools/discussions/categories/show-and-tell)分享你的项目。
- 浏览全部 [Antom AI Tools 讨论](https://github.com/ant-intl/antom-ai-tools/discussions)。

使用微信或企业微信扫描下方二维码，加入「Antom 开发者」交流群。二维码在 11 月 27 日前有效。

<img src="assets/wechat-group-qr-1217.png" alt="Antom 开发者交流群二维码" width="360" />


如需技术支持，请通过 `TechnicalService@antom.com` 联系 Antom 技术服务团队。

如果 Antom AI Tools 对你有帮助，欢迎为仓库点 Star，关注后续更新。

## 许可证

仓库采用 MIT 许可证，详见 [`LICENSE`](LICENSE)。

`antom-channel-integration` 技能及其 ACI CLI 保留原有的 [Apache-2.0 许可证](skills/antom-channel-integration/scripts/aci-cli/THIRD-PARTY-NOTICES.md#component-license)。CLI 依赖保留各自的[第三方声明](skills/antom-channel-integration/scripts/aci-cli/THIRD-PARTY-NOTICES.md)。AIS SDK 随技能和 CLI 一起分发。机构协议和其他平台库保留各自的权利。
