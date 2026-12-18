# AgentRQ 工作区接入配置

本插件通过 `mcp.json` 把 **AgentRQ 工作区 MCP 服务**声明为 AGH 连接。
该服务是远程 HTTP 服务（streamable HTTP 传输），**需要填写 URL 与工作区令牌**。
上游包本身是一个宿主插件，它自己 mount 一个 MCP 客户端连到同一个端点；
本插件把这份声明交回 AGH 的连接配置，工具面由服务端在连接启用后注册。

## 1. 要填的是什么

`mcp.json` 已经写好端点形状，只有令牌是占位符：

```json
{
  "mcpServers": {
    "agentrq": {
      "type": "http",
      "url": "https://mcp.agentrq.com/mcp/workspace?token=${AGENTRQ_WORKSPACE_TOKEN}"
    }
  }
}
```

- **URL**：所有工作区共用同一个地址 `https://mcp.agentrq.com/mcp/workspace`；自建服务端时把 host 换成自己的域，例如 `https://mcp.<your-domain>/mcp/workspace`。
- **令牌**：`?token=` 查询参数既是凭据，也决定连到哪一个工作区。它由 AgentRQ 在启动 agent 时签发——在跑着 `agentrqd` 的机器上启动一次该工作区的 agent，从它写出的 `.mcp.json` 里复制 `agentrq-workspace` 那条 URL 即可。
- 如果部署偏好 `Authorization` 头而不是查询参数，把令牌放进环境变量 `AGENTRQ_WORKSPACE_TOKEN`；插件自带的只读工具会识别这种形式。

**永远不要把真实令牌写进本仓库或 `mcp.json`。** 占位符 `${AGENTRQ_WORKSPACE_TOKEN}` 是唯一应当提交进版本库的形态。

## 2. 在哪里改

- 本包内的 `mcp.json`：安装前的声明来源。
- 安装后：在 AGH 的 **Connections（MCP）** 里编辑 `agentrq` 连接，改 URL 或环境变量；改完需要重新做连接测试并手动启用。
- 容器或 CI 场景：直接导出环境变量，不必改文件。

```bash
export AGENTRQ_WORKSPACE_MCP_URL='https://mcp.agentrq.com/mcp/workspace?token=<token>'
# 或只给令牌，URL 用默认端点
export AGENTRQ_WORKSPACE_TOKEN='<token>'
```

## 3. 令牌从哪里申请

令牌不是在本插件里申请的自有凭据，而是 AgentRQ 工作区自己的长期访问令牌：

1. 在机器上安装并运行 `agentrqd`（AgentRQ 守护进程）。
2. 在该机器上启动一次目标工作区的 agent，AgentRQ 会在 agent 目录写出 `.mcp.json`。
3. 复制其中 `agentrq-workspace` 那条 URL（形如 `https://mcp.agentrq.com/mcp/workspace?token=…`），粘贴到 AGH 的 `agentrq` 连接里。

上游文档没有提供自助注册页面；令牌一律通过上面的守护进程流程获得。多个工作区各自有独立令牌，**一个连接只服务一个工作区**——需要同时接多个工作区时，为每个工作区建一个连接，各自带自己的 URL。

## 4. 启用顺序与排错

1. 先跑一次只读工具 `agentrq_workspace_status`：它会报告端点来源（`mcp.json` 还是环境变量）、凭据是否就位，缺失时给出可复制的修复步骤。加 `{"showEffectiveUrl": true}` 可以看到脱敏后的完整端点。
2. 在 **Connections（MCP）** 里做连接测试；测试成功不会自动启用，需要再手动启用。
3. 本地沙箱默认 `strict` 会阻断网络，连接远程端点前需要显式选择允许网络的沙箱档位，并在测试中确认。
4. 失败时先区分两类原因：
   - **未配置/令牌失效**：状态工具会显示「凭据：缺失」，或连接测试返回 401/403。按第 3 节重新取令牌。
   - **网络不可达**：状态工具显示凭据已就位但仍连不上，检查沙箱网络档位、域名是否可达，以及自建服务端的 host 是否写对。

## 5. 本插件不做什么

- 不复制、不伪造服务端的七个工具（`task`、`memory`、`skills`、`workspace`、`siteTools`、`pano`、`help`），它们由 MCP 连接启用后由服务端自己注册。
- 不实现「每个任务一个独立会话」的投递逻辑——那依赖宿主自己的 agent 调度面，社区插件无法表达；本插件以 `agentrq-protocol` 技能说明协作约定替代。
- 不发起任何网络写操作，也不在安装期执行上游代码。
