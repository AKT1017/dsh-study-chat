import { useEffect, useRef, useState } from 'react'
import { clearChatSkills, compactChat, inspectContext, loadChatSkill, newChat } from '../../services/chat/store.js'
import { localCall, useEngine, type Engine, type LocalSkill } from '../../services/chat/localTools.js'

export const commands = [
  ['/clear', '开启空白会话，保留原历史'],
  ['/compact', '总结较早上下文，保留最近两轮原文'],
  ['/context', '查看当前上下文、摘要和已加载 Skill'],
  ['/skills', '列出本机 Skill'],
  ['/skill', '加载 Skill · /skill 名称'],
  ['/unskill', '卸载当前会话的所有 Skill'],
  ['/explain', '分层讲解概念并给例子'],
  ['/eli5', '用简单语言和生活类比解释'],
  ['/summarize', '提炼重点、结论和待办'],
  ['/translate', '自然翻译并保留术语与语气'],
  ['/rewrite', '保留原意，改写得更清晰'],
  ['/proofread', '检查错别字、语法和表达'],
  ['/email', '起草合适语气的邮件'],
  ['/plan', '拆成可执行步骤和里程碑'],
  ['/todo', '提取待办事项和优先级'],
  ['/brainstorm', '发散多个新颖且可行的点子'],
  ['/compare', '按关键维度比较并给建议'],
  ['/quiz', '生成练习题与独立答案区'],
  ['/flashcards', '整理成问答式记忆卡片'],
  ['/review', '给出优点、问题和改进方案'],
  ['/debug', '定位原因并给最小修复方案'],
  ['/mindmap', '输出可渲染的 Mermaid 思维导图'],
  ['/flowchart', '输出可渲染的 Mermaid 流程图'],
  ['/chart', '用 Mermaid 图表展示数据或关系'],
  ['/help', '显示斜杠命令列表'],
] as const
const promptModes: Record<string, (text: string) => string> = {
  '/explain': text => `请循序渐进地讲解下面内容：先给直观解释，再说明关键原理，最后举一个具体例子。根据难度调整深度。\n\n${text}`,
  '/eli5': text => `请用尽量简单的日常语言解释下面内容，避免术语；用一个贴切的生活类比，再补上一句准确的定义：\n\n${text}`,
  '/summarize': text => `请总结下面内容，保留核心观点、关键事实、结论和行动项，不添加原文没有的信息：\n\n${text}`,
  '/translate': text => `请将下面内容翻译成另一种语言，依据原文自动判断目标语言；保留专有名词、格式和原有语气，只输出译文并在必要时简注歧义：\n\n${text}`,
  '/rewrite': text => `请在不改变事实和原意的前提下，把下面内容改写得更清楚、自然、简洁：\n\n${text}`,
  '/proofread': text => `请校对下面内容，修正错别字、语法、标点和不自然表达。先给修订稿，再简要列出重要改动：\n\n${text}`,
  '/email': text => `请根据下面信息起草一封合适的邮件，包含主题、称呼、正文和结尾。缺少的事实用简短占位符，不要臆造：\n\n${text}`,
  '/plan': text => `请把下面目标转成现实、可执行的计划：按阶段列出步骤、交付结果、时间估算、依赖和风险；信息不足时先说明假设：\n\n${text}`,
  '/todo': text => `请从下面内容中提取清晰的待办清单，使用 Markdown 复选框，并标注优先级、负责人或截止时间（仅在原文有依据时填写）：\n\n${text}`,
  '/brainstorm': text => `围绕下面主题提出 10 个有差异、可落地的想法。每个想法用一句话说明价值，并挑出最值得先试的 3 个：\n\n${text}`,
  '/compare': text => `请比较下面提到的选项，先确认比较对象，再用 Markdown 表格按重要维度对比，最后依据用户目标给出建议；缺少信息时标注未知：\n\n${text}`,
  '/quiz': text => `围绕下面内容生成 5 道由易到难的测验题。先列题目，再用折叠区或明显分隔线单独放答案与简析，避免一眼看到答案：\n\n${text}`,
  '/flashcards': text => `把下面内容整理成简明记忆卡片，使用“正面问题 → 背面答案”格式；覆盖核心概念和易混点，每张卡只考一个知识点：\n\n${text}`,
  '/review': text => `请认真审阅下面内容，按“做得好的地方、具体问题、影响、可执行的修改建议”组织反馈。引用原文依据，不要只给笼统评价：\n\n${text}`,
  '/debug': text => `请协助排查下面的问题：先总结现象和最可能根因，再给最小复现/检查步骤与修复方案；不要声称运行过未实际运行的代码：\n\n${text}`,
  '/mindmap': text => `请围绕下面主题创建一张清晰的 Mermaid 思维导图。只输出 mermaid 标记的代码块，使用 mindmap 语法，层级适中、节点短而具体，确保可以直接渲染：\n\n${text}`,
  '/flowchart': text => `请把下面流程转为 Mermaid 流程图。只输出 mermaid 标记的代码块，使用 flowchart TD 语法；决策节点标清分支，并避免特殊字符导致语法错误：\n\n${text}`,
  '/chart': text => `请用最适合的 Mermaid 图表展示下面的数据或关系。只输出 mermaid 标记的代码块；优先使用 xychart-beta、pie、timeline 或 quadrantChart，数据不足时改用概念关系图，不得编造数值：\n\n${text}`,
}

export const argumentsFor: Record<string, string> = {
  '/skill': '名称',
  ...Object.fromEntries(Object.keys(promptModes).map(command => [command, '内容'])),
}

export type CommandEntry = { name: string; description: string; argument?: string; value?: string }
export function commandMatches(input: string, skills: string[]): CommandEntry[] {
  const query = input.trimStart().toLowerCase()
  if (query.startsWith('/skill ') && !query.slice(7).includes(' ')) {
    return skills.filter(name => name.toLowerCase().includes(query.slice(7))).slice(0, 12)
      .map(name => ({ name, description: '加载本地 Skill', value: '/skill ' + name }))
  }
  if (!/^\/[a-z-]*$/i.test(query)) return []
  return commands.filter(([name, description]) =>
    name.startsWith(query) || description.toLowerCase().includes(query.slice(1)))
    .map(([name, description]) => ({ name, description, argument: argumentsFor[name] }))
}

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
    const promptMode = promptModes[name]
    if (promptMode) {
      if (!args) {
        setNotice(`请在 ${name} 后输入要处理的内容。`)
        return { handled: true }
      }
      return { handled: false, engine, text: promptMode(args) }
    }
    if (!commands.some(([command]) => command === name)) return { handled: false, engine, text: value }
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
