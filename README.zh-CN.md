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
| [antom-onboarding](skills/antom-onboarding/SKILL.md) | 了解入驻要求、准备材料、查询进度 | 申请开通收款需要准备哪些材料？ |
| [antom-reconciliation-expert](skills/antom-reconciliation-expert/SKILL.md) | 核对结算金额、分析费用 | 找出这份结算明细中金额不一致的记录。 |
| [antom-channel-integration](skills/antom-channel-integration/SKILL.md) | 为收单机构和支付服务商开发 AIS Java 渠道适配器，支持 Antom 渠道反接 | 根据我方接口文档，完成渠道适配器开发，包括字段映射、结果码映射、加解密和签名验签，并生成可交付的 JAR 包。 |

[沙箱测试卡](https://docs.antom.com/ac/ref/card.md) · [测试钱包](https://docs.antom.com/ac/ref/testwallet.md) · [渠道接入 CLI](skills/antom-channel-integration/scripts/aci-cli/README.md) · [渠道测试工作台](skills/antom-channel-integration/references/workbench.md)

## Antom CLI

Antom CLI 用于沙箱联调、问题排查和交易核对。**`antom payments` 仅用于沙箱验证。** 生产环境的支付、请款和退款应由业务应用通过 Antom API 或 SDK 执行。

下表仅列出部分常用命令。运行 `antom --map` 查看当前版本的完整命令树。

| 任务 | 常用命令 |
|---|---|
| 配置 AI 助手、登录商户账户 | `antom agent setup`、`antom login` |
| 创建或复用测试沙箱 | `antom sandbox create` |
| 在**沙箱**中测试支付、请款、撤销、退款、支付方式保存、授权、订阅计费和通知回调 | `antom payments`、`antom vaults`、`antom authorizations`、`antom billing`、`antom notification` |
| 按请求 ID 诊断支付请求 | `antom integration diagnose` |
| 查询交易明细，获取对账文件下载链接 | `antom report transaction-detail`、`antom report download-list` |

`antom report` 默认查询沙箱数据。核对生产交易或获取生产对账文件时，需使用有权限的商户账户，并在该次查询中添加 `--live`。详见 [Antom CLI 使用指南](https://docs.antom.com/ac/ref/antom_cli?lang=zh-cn)。

### Antom MCP 服务

在支持 MCP 的客户端中，助手可以查询支付和退款结果、诊断失败请求、获取账单下载链接等。

[Antom MCP](https://docs.antom.com/ac/ref/mcp?lang=zh-cn) 目前按白名单开放。请在客户端完成 OAuth 授权，测试和生产环境分别管理权限。可用工具以当前连接为准。

<a id="从-github-安装"></a>

## 平台支持与安装

把下面这句话发给 AI 助手，或从表格中选择适合你平台的安装方式。

> 请阅读 https://docs.antom.com/ac/ref/agent-setup 并检查我的环境，帮我配置当前平台的 Antom 插件。需要 Antom CLI 时，请引导我安装并验证。

以 `/` 开头的命令在对应平台的聊天窗口输入，其余命令在终端运行。多条命令按顺序执行。

| 平台 | 安装命令 | 官方市场 |
|---|---|---|
| Cursor | `/add-plugin antom-integration` | [Cursor 插件市场](https://cursor.com/marketplace/antom) |
| Gemini CLI | `gemini extensions install https://github.com/ant-intl/antom-ai-tools` | [Gemini CLI 扩展目录](https://geminicli.com/extensions/) |
| Codex / ChatGPT | `codex plugin marketplace add ant-intl/antom-ai-tools`<br>`codex plugin add antom@antom-ai-tools` | [ChatGPT 插件目录](https://chatgpt.com/plugins/plugins_6a96e1a333088191a3d94d8e5d379c10) |
| Claude Code | `/plugin marketplace add ant-intl/antom-ai-tools`<br>`/plugin install antom@antom` | — |
| Qoder CLI | `qodercli plugins marketplace add ant-intl/antom-ai-tools`<br>`qodercli plugins install antom@antom` | [Qoder 插件市场](https://qoder.com/zh/marketplace/plugin?id=d799dcef-1fe5-4fd8-81fd-5e41dcfd4fa7) |
| Antigravity | *即将推出* | — |

建议直接从 GitHub 安装，以获取最新的插件和技能。各平台官方市场的更新可能会有延迟。各平台支持的功能详见 [Antom AI Tools 官方文档](https://docs.antom.com/ac/ref/ai-tools?lang=zh-cn)。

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

<img src="assets/wechat-group-qr-1223.png" alt="Antom 开发者交流群二维码" width="360" />


如需技术支持，请通过 `TechnicalService@antom.com` 联系 Antom 技术服务团队。

如果 Antom AI Tools 对你有帮助，欢迎为仓库点 Star，关注后续更新。

## 许可证

仓库采用 MIT 许可证，详见 [`LICENSE`](LICENSE)。

`antom-channel-integration` 技能及其 ACI CLI 保留原有的 [Apache-2.0 许可证](skills/antom-channel-integration/scripts/aci-cli/THIRD-PARTY-NOTICES.md#component-license)。CLI 依赖保留各自的[第三方声明](skills/antom-channel-integration/scripts/aci-cli/THIRD-PARTY-NOTICES.md)。AIS SDK 随技能和 CLI 一起分发。机构协议和其他平台库保留各自的权利。
