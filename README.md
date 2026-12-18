# @agentrq/agh-plugin-agentrq

AgentRQ 工作区接入 AGH 的社区插件。

[AgentRQ](https://agentrq.com) 把任务、记忆、技能、站点工具与帮助都放在**一个工作区 MCP 端点**上。本插件把该端点声明为 AGH 连接（`mcp.json`，streamable HTTP），模型因此得到 `mcp__agentrq__*` 系列工具；另注册一个只读工具报告接入状态，并附带 `agentrq-protocol` 技能说明远程协作约定。

## 安装

```sh
agh plugins add @agentrq/agh-plugin-agentrq
```

安装前先按 [SETUP.md](./SETUP.md) 取得工作区令牌，并把 `mcp.json` 里的 `${AGENTRQ_WORKSPACE_TOKEN}` 换成环境变量或真实 URL；`mcp.json` 里绝不提交真实令牌。

## 模型得到什么

| 工具 | 用途 |
|---|---|
| `mcp__agentrq__task` | 任务：`get`（不带 `taskId` 时取出下一个派给你的任务）、`create`、`updateStatus`、`updateBody`、`reply`（远程人类唯一看得见的东西）、`elicit`、`getAttachment` |
| `mcp__agentrq__memory` | 工作区记忆：`load`、`save`、`delete` |
| `mcp__agentrq__skills` | 工作区技能：`search`、`load`、`save`、`delete` |
| `mcp__agentrq__workspace` | `get`（标题与使命）与 `publishEvent` |
| `mcp__agentrq__siteTools` | 人类从浏览器扩展共享的站点工具：`search`、`getDefinition`、`call` |
| `mcp__agentrq__pano` | 账号内共享文档：`save`、`read`、`comment`、`attach`、`delete` |
| `mcp__agentrq__help` | 其余工具的调用方式 |

七个工具都由 AgentRQ 服务端提供，本插件不复制、不伪造。

本插件自己注册的部分：

| 名称 | 类型 | 用途 |
|---|---|---|
| `agentrq_workspace_status` | 工具（只读） | 报告端点来源、凭据是否就位，缺失时给出可复制的修复步骤；`showEffectiveUrl` 显示脱敏后的端点 |
| `agentrq-protocol` | 技能 | 远程协作约定：先认领任务、过程要叙述、完成要总结 |

## 配置

| 键 | 默认 | 含义 |
|---|---|---|
| `AGENTRQ_WORKSPACE_MCP_URL` | — | 工作区 MCP 端点，含 `?token=…` 凭据；未设置时用 `mcp.json` 声明的端点 |
| `AGENTRQ_WORKSPACE_TOKEN` | — | 省略查询参数、改用 `Authorization: Bearer` 时的令牌 |

## 已知限制

- **一个连接一个工作区**：每个连接只带一条 URL；多个工作区需要多个连接。
- **不实现每任务独立会话**：上游把每个任务投递进独立会话的能力依赖宿主自己的 agent 调度面，社区插件无法表达；协作约定改由 `agentrq-protocol` 技能承载。
- **不实现附件与权限裁决的桥接**：`getAttachment` 仍是模型侧的工具调用，`notifications/claude/channel/permission` 不消费。
- **接入自检不联网**：`agentrq_workspace_status` 只读本地配置，不会替你验证服务端可达性；连通性以 Connections 里的连接测试为准。

## License

[Apache-2.0](./LICENSE)。
