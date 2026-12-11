import { useEffect, useRef, useState } from 'react'
import { clearChatSkills, compactChat, inspectContext, loadChatSkill, newChat } from '../../services/chat/store.js'
import { isEngine, localCall, setEngine, useEngine, type Engine, type LocalSkill, type ToolStatus } from '../../services/chat/localTools.js'

export const commands = [
  ['/clear', '开启空白会话，保留原历史'],
  ['/compact', '总结较早上下文，保留最近两轮原文'],
  ['/context', '查看当前上下文、摘要和已加载 Skill'],
  ['/skills', '列出本机 Skill'],
  ['/skill', '加载 Skill · /skill 名称'],
  ['/unskill', '卸载当前会话的所有 Skill'],
  ['/claude', '本轮使用 Claude Code · /claude 问题'],
  ['/codex', '本轮使用 Codex · /codex 问题'],
  ['/both', '并行调用两个 CLI 并对比答案'],
  ['/deepseek', '本轮直接回答，不调用 CLI'],
  ['/auto', '让 AI 决定本轮是否调用 CLI'],
  ['/cli', '重新检测 CLI 安装与登录状态'],
  ['/use', '切换默认处理器 · /use auto|deepseek|claude|codex|both'],
  ['/help', '显示斜杠命令列表'],
] as const
export const backendNames = { auto: '自动', deepseek: '直接回答', claude: 'Claude Code', codex: 'Codex', both: 'Claude + Codex' }

type Outcome = { handled: true } | { handled: false; engine: Engine; text: string }

export function useSlashCommands(sessionId: string | null, setText: (value: string) => void) {
  const engine = useEngine()
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const active = useRef<AbortController | null>(null)
  useEffect(() => () => active.current?.abort(), [])

  const submit = (value: string): Outcome => {
    const input = value.trim()
    const [name] = input.split(/\s+/, 1)
    const args = input.slice(name.length).trim()
    if (!commands.some(([command]) => command === name)) return { handled: false, engine, text: value }
    const route = name.slice(1)
    if (isEngine(route)) {
      if (args) return { handled: false, engine: route, text: args }
      setNotice('请输入问题，例如 ' + name + ' 分析这两种做法的优缺点。')
      return { handled: true }
    }
    if (busy) return { handled: true }
    setText('')
    const controller = new AbortController()
    active.current = controller
    setBusy(true)
    setNotice('')
    void (async () => {
      switch (name) {
        case '/clear': clearChatSkills(null); newChat(); setNotice('已开启空白会话。'); break
        case '/context': {
          const current = inspectContext(sessionId)
          setNotice([
            '发送原文 ' + current.messages + ' 条 · 已压缩 ' + current.compacted + ' 条',
            '上轮输入上下文 ' + (current.lastTokens?.toLocaleString() ?? '—') + ' Token',
            'Skill：' + (current.skills.join('、') || '无'), current.summary,
          ].filter(Boolean).join('\n'))
          break
        }
        case '/compact':
          if (!sessionId) throw new Error('请先创建对话。')
          setNotice('正在由 DeepSeek 生成摘要…')
          await compactChat(sessionId, controller.signal)
          setNotice('已压缩较早上下文。使用 /context 查看摘要。')
          break
        case '/skills': {
          const skills = await localCall<string[]>('skills', undefined, controller.signal)
          setNotice(skills.length ? skills.join('\n') : '未找到本机 Skill。')
          break
        }
        case '/skill': {
          if (!args) throw new Error('请使用 /skill 名称，可用 /skills 查看。')
          const skill = await localCall<LocalSkill>('skill', { name: args }, controller.signal)
          loadChatSkill(sessionId, skill)
          setNotice('已加载 ' + skill.name + '，后续请求会携带该 Skill 的说明。')
          break
        }
        case '/unskill':
          clearChatSkills(sessionId)
          setNotice('已卸载当前 Skill。')
          break
        case '/cli': {
          const statuses = await localCall<ToolStatus[]>('status', undefined, controller.signal)
          setNotice(statuses.map(item => backendNames[item.name as Engine] + ' · ' +
            (!item.installed ? '未安装' : item.authenticated === true ? '已登录' :
              item.authenticated === false ? '未登录' : '登录状态未知')).join('\n'))
          break
        }
        case '/use':
          if (!isEngine(args)) throw new Error('可用处理器：auto、deepseek、claude、codex、both。')
          setEngine(args)
          setNotice('默认处理器已设为 ' + backendNames[args] + '。')
          break
        default: setNotice(commands.map(([command, description]) => command + ' · ' + description).join('\n'))
      }
    })().catch(error => {
      if (!controller.signal.aborted) setNotice(error.message)
    }).finally(() => {
      if (!controller.signal.aborted) setBusy(false)
      if (active.current === controller) active.current = null
    })
    return { handled: true }
  }

  return { engine, busy, notice, setNotice, submit }
}
