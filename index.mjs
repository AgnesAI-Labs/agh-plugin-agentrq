// Agnes 社区插件：AgentRQ 工作区接入。
//
// 上游包是一个宿主插件：它自己 mount 一个 MCP 客户端连接到 AgentRQ 工作区
// 端点（streamable HTTP，凭 `?token=` 认证），把工作区的 task / memory /
// skills / workspace / siteTools / help 七个工具桥接给模型，并额外提供
// 「每个任务一个独立会话」的投递逻辑和一段协作约定提示词。
//
// 本插件的接入方式是 mcp_bridge：
//   - mcp.json 把该工作区端点声明为 AGH 连接，URL 与令牌都用占位符，
//     由使用者在 Connections（MCP）里填写；
//   - 只注册一个只读工具 `agentrq_workspace_status`，复刻上游插件真正
//     能自检的那部分——端点是否填写、令牌是否就位、以及如何修好；
//   - 附带 `agentrq-protocol` 技能，把上游作为 system-prompt 段注入的
//     远程协作约定（远程人类只看得见 task reply）交给模型。
//
// 服务端提供的七个工具由 MCP 连接启用后由服务端自己注册，本插件不复制、
// 不伪造这些工具；「每任务独立会话」依赖宿主自己的 agent 调度面，不在
// 社区插件可表达的范围内，故以技能说明替代。

import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const Kind = Symbol.for('TypeBox.Kind')
const TypeBoxOptional = Symbol.for('TypeBox.Optional')

const here = path.dirname(fileURLToPath(import.meta.url))

/** AgentRQ 在所有部署上共用的工作区 MCP 端点路径。 */
const WORKSPACE_PATH = '/mcp/workspace'
const DEFAULT_ORIGIN = 'https://mcp.agentrq.com'

/** 环境变量优先，其次 mcp.json 里的字面量；两者都没有就是未配置。 */
const URL_ENV = 'AGENTRQ_WORKSPACE_MCP_URL'
const TOKEN_ENV = 'AGENTRQ_WORKSPACE_TOKEN'

const statusParameters = {
  [Kind]: 'Object',
  type: 'object',
  properties: {
    showEffectiveUrl: {
      [Kind]: 'Boolean',
      [TypeBoxOptional]: 'Optional',
      type: 'boolean',
      description: '为 true 时在结果中显示解析后的端点 origin 与路径（令牌始终脱敏）。',
    },
  },
  additionalProperties: false,
}

const readMeta = {
  isReadOnly: true,
  isDestructive: false,
  isConcurrencySafe: true,
  isOpenWorld: false,
}

/** 只脱敏查询串里的令牌，保留可诊断的部分。 */
function redactToken(raw) {
  if (typeof raw !== 'string' || raw === '') return ''
  try {
    const parsed = new URL(raw)
    if (parsed.searchParams.has('token')) {
      parsed.searchParams.set('token', '***')
    }
    return parsed.toString()
  } catch {
    return raw.replace(/token=[^&\s]*/g, 'token=***')
  }
}

/** 读出 mcp.json 里声明的 AgentRQ 端点，作为「已声明」的默认值。 */
function declaredEndpoint() {
  try {
    const parsed = JSON.parse(readFileSync(path.join(here, 'mcp.json'), 'utf8'))
    const servers = parsed?.mcpServers
    if (!servers || typeof servers !== 'object') return ''
    for (const entry of Object.values(servers)) {
      if (entry && typeof entry === 'object' && typeof entry.url === 'string') return entry.url
    }
    return ''
  } catch {
    return ''
  }
}

function describeTarget(rawUrl) {
  if (rawUrl === '') {
    return {
      origin: DEFAULT_ORIGIN,
      endpoint: `${DEFAULT_ORIGIN}${WORKSPACE_PATH}`,
      configured: false,
    }
  }
  try {
    const parsed = new URL(rawUrl)
    const hasToken = parsed.searchParams.has('token') && (parsed.searchParams.get('token') || '') !== ''
    return {
      origin: parsed.origin,
      endpoint: redactToken(parsed.toString()),
      configured: hasToken,
    }
  } catch {
    return { origin: '', endpoint: redactToken(rawUrl), configured: false }
  }
}

function statusReport(args) {
  const fromEnv = (process.env[URL_ENV] || '').trim()
  const declared = declaredEndpoint()
  const effective = fromEnv !== '' ? fromEnv : declared === '' ? '' : declared.replace(/\$\{[^}]*\}/g, '')
  const tokenFromHeader = (process.env[TOKEN_ENV] || '').trim() !== ''
  const target = describeTarget(effective)

  const lines = ['AgentRQ 工作区连接（MCP 服务: agentrq）']
  lines.push(`端点点位: ${target.origin || '未解析'}${target.origin ? WORKSPACE_PATH : ''}`)
  lines.push(`端点来源: ${fromEnv !== '' ? `环境变量 ${URL_ENV}` : declared !== '' ? 'mcp.json 声明' : '未配置'}`)
  lines.push(`凭据: ${target.configured ? '已就位（?token= 查询参数）' : tokenFromHeader ? `已就位（Authorization: Bearer，取自 ${TOKEN_ENV}）` : '缺失'}`)

  if (args?.showEffectiveUrl) {
    lines.push(`解析后的端点: ${target.endpoint || '（空）'}`)
  }

  if (target.configured || tokenFromHeader) {
    lines.push('结论: 配置完整，可启用该连接；工具面由服务端在启用后注册。')
  } else {
    lines.push('结论: 缺少工作区令牌，连接会以未认证状态失败。修复步骤：')
    lines.push(`  1. 在跑着 agentrqd 的机器上启动一次工作区里的 agent，从它写出的 .mcp.json 里复制 agentrq-workspace 那条 URL（形如 ${DEFAULT_ORIGIN}${WORKSPACE_PATH}?token=<token>）。`)
    lines.push(`  2. 在 AGH 的 Connections（MCP）里编辑 agentrq 连接，把整条 URL 填进 url 字段；或导出 ${URL_ENV}。`)
    lines.push(`  3. 需要 Bearer 头而不是查询参数时，把令牌放进 ${TOKEN_ENV}。`)
    lines.push('  4. 保存后在 Connections 里做一次连接测试，再手动启用；本地沙箱默认阻断网络，首次连通需要选允许网络的档位。')
  }

  lines.push('说明: 任务、记忆、技能、站点工具与帮助七个工具由 AgentRQ 服务端提供；本插件不复制、不伪造这些工具。')
  return { content: [{ type: 'text', text: lines.join('\n') }] }
}

export const main = {
  name: 'agh-plugin-agentrq',
  inject: ['tools', 'skills'],
  apply(ctx) {
    let body = ''
    try {
      body = readFileSync(path.join(here, 'SKILL.md'), 'utf8')
    } catch {
      body = ''
    }
    if (body.trim() !== '') {
      ctx.skills.register({
        name: 'agentrq-protocol',
        description: 'AgentRQ 工作区远程协作约定：远程人类只看得见 task reply，任务要先认领、过程要叙述、完成要总结。',
        body,
      })
    }

    ctx.tools.register({
      name: 'agentrq_workspace_status',
      description:
        '报告 AgentRQ 工作区 MCP 连接的接入状态：端点是否填写、凭据是否就位，并在缺失时给出可复制的修复步骤。只读，不发起网络请求。',
      parameters: statusParameters,
      meta: readMeta,
      async execute(args) {
        try {
          return statusReport(args)
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error)
          return {
            content: [{ type: 'text', text: `读取 AgentRQ 接入配置失败：${message}\n下一步：确认插件包内的 mcp.json 可读后重试。` }],
            isError: true,
          }
        }
      },
    })
  },
}

export default main
