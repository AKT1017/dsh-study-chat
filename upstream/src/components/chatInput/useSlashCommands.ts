import { useEffect, useRef, useState } from 'react'
import { clearChatSkills, compactChat, inspectContext, loadChatSkill, newChat } from '../../services/chat/store.js'
import { localCall, useEngine, type Engine, type LocalSkill } from '../../services/chat/localTools.js'

/** 保持主面板精简；18 种写作、学习和图表任务收进 /task 子菜单。 */
export const commands = [
  ['/clear', '开启空白会话，保留原历史'],
  ['/compact', '总结较早上下文，保留最近两轮原文'],
  ['/context', '查看上下文、摘要和已加载 Skill'],
  ['/skills', '列出本机 Skill'],
  ['/skill', '加载本机 Skill · /skill 名称'],
  ['/unskill', '卸载当前会话的 Skill'],
  ['/task', '常用任务：讲解、总结、写作、学习、图表'],
  ['/help', '显示命令与任务用法'],
] as const

const tasks = [
  { id: 'explain', label: '讲解', description: '循序渐进解释原理并举例', prompt: (text: string) => `请循序渐进地讲解下面内容：先给直观解释，再说明关键原理，最后举一个具体例子。根据难度调整深度。\n\n${text}` },
  { id: 'eli5', label: '简单解释', description: '用日常语言和生活类比说明', prompt: (text: string) => `请用简单日常语言解释下面内容，避免术语；用生活类比说明，再补一句准确的定义。\n\n${text}` },
  { id: 'summarize', label: '总结', description: '提炼重点、结论和行动项', prompt: (text: string) => `请总结下面内容，保留核心观点、关键事实、结论和行动项，不添加原文没有的信息。\n\n${text}` },
  { id: 'translate', label: '翻译', description: '保留术语、格式和语气', prompt: (text: string) => `请将下面内容翻译成另一种语言，依据原文自动判断目标语言；保留专有名词、格式和原有语气，只输出译文并在必要时简注歧义。\n\n${text}` },
  { id: 'rewrite', label: '改写', description: '保留原意，写得更清楚自然', prompt: (text: string) => `请在不改变事实和原意的前提下，把下面内容改写得更清楚、自然、简洁。\n\n${text}` },
  { id: 'proofread', label: '校对', description: '检查错字、语法与标点', prompt: (text: string) => `请校对下面内容，修正错别字、语法、标点和不自然表达。先给修订稿，再简要列出重要改动。\n\n${text}` },
  { id: 'email', label: '邮件', description: '起草主题、正文和结尾', prompt: (text: string) => `请根据下面信息起草一封合适的邮件，包含主题、称呼、正文和结尾。缺少的事实用简短占位符，不要臆造。\n\n${text}` },
  { id: 'plan', label: '计划', description: '拆成步骤、里程碑和风险', prompt: (text: string) => `请把下面目标转成现实、可执行的计划：按阶段列出步骤、交付结果、时间估算、依赖和风险；信息不足时先说明假设。\n\n${text}` },
  { id: 'todo', label: '待办', description: '抽取任务与优先级', prompt: (text: string) => `请从下面内容中提取清晰的待办清单，使用 Markdown 复选框，并标注优先级、负责人或截止时间（仅在原文有依据时填写）。\n\n${text}` },
  { id: 'brainstorm', label: '头脑风暴', description: '提出多种新颖可行的点子', prompt: (text: string) => `围绕下面主题提出 10 个有差异、可落地的想法。每个想法用一句话说明价值，并挑出最值得先试的 3 个。\n\n${text}` },
  { id: 'compare', label: '比较', description: '对比选项并给出适用建议', prompt: (text: string) => `请比较下面提到的选项，先确认比较对象，再用 Markdown 表格按重要维度对比，最后依据用户目标给出建议；缺少信息时标注未知。\n\n${text}` },
  { id: 'quiz', label: '测验', description: '生成题目并把答案单独放置', prompt: (text: string) => `围绕下面内容生成 5 道由易到难的测验题。先列题目，再用明显分隔线单独放答案与简析，避免一眼看到答案。\n\n${text}` },
  { id: 'flashcards', label: '记忆卡', description: '生成正面问题与背面答案', prompt: (text: string) => `把下面内容整理成简明记忆卡片，使用“正面问题 → 背面答案”格式；覆盖核心概念和易混点，每张卡只考一个知识点。\n\n${text}` },
  { id: 'review', label: '审阅', description: '指出优点、问题和修改建议', prompt: (text: string) => `请认真审阅下面内容，按“做得好的地方、具体问题、影响、可执行的修改建议”组织反馈。引用原文依据，不要只给笼统评价。\n\n${text}` },
  { id: 'debug', label: '排查', description: '分析原因与最小修复方案', prompt: (text: string) => `请协助排查下面的问题：先总结现象和最可能根因，再给最小复现/检查步骤与修复方案；不要声称运行过未实际运行的代码。\n\n${text}` },
  { id: 'mindmap', label: '思维导图', description: '生成清晰可读的 Mermaid 思维导图', prompt: (text: string) => `请围绕主题生成清晰的 Mermaid 思维导图，只输出 mermaid 代码围栏。最多 12 个节点、最多 4 层；每个节点控制在 12 个汉字以内，避免拥挤，优先用横向布局。\n\n${text}` },
  { id: 'flowchart', label: '流程图', description: '生成适配聊天宽度的 Mermaid 流程图', prompt: (text: string) => `请把流程转为 Mermaid 流程图，只输出 mermaid 代码围栏。优先 flowchart LR；总节点不超过 12 个、分支标签简短、节点文字不超过两行。流程太复杂时拆成多个小图。\n\n${text}` },
  { id: 'chart', label: '图表', description: '把数据或关系转成 Mermaid 图表', prompt: (text: string) => `判断图表是否能清楚表达下面的数据或关系；如果可以，只输出 mermaid 代码围栏。图表适配约 640×400 的聊天区域，标签至少 16px 的视觉大小、保持简短，最多 10 个数据项；不编造缺失数值，过多信息时拆图或改用表格。\n\n${text}` },
] as const

export const argumentsFor: Record<string, string> = { '/skill': '名称', '/task': '类型与内容' }
export type CommandEntry = { name: string; description: string; argument?: string; value?: string }

export function commandMatches(input: string, skills: string[]): CommandEntry[] {
  const query = input.trimStart().toLowerCase()
  if (query.startsWith('/skill ') && !query.slice(7).includes(' ')) {
    return skills.filter(name => name.toLowerCase().includes(query.slice(7))).slice(0, 12)
      .map(name => ({ name, description: '加载本地 Skill', value: '/skill ' + name }))
  }
  if (query.startsWith('/task ')) {
    const taskQuery = query.slice(6)
    if (taskQuery.includes(' ')) return []
    return tasks.filter(task => task.id.includes(taskQuery) || task.label.toLowerCase().includes(taskQuery) || task.description.includes(taskQuery))
      .map(task => ({ name: task.label, description: task.description, value: '/task ' + task.id, argument: '内容' }))
  }
  if (!/^\/[a-z-]*$/i.test(query)) return []
  return commands.filter(([name, description]) => name.startsWith(query) || description.toLowerCase().includes(query.slice(1)))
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
    if (name === '/task') {
      const split = args.search(/\s/)
      const taskId = split < 0 ? args : args.slice(0, split)
      const content = split < 0 ? '' : args.slice(split).trim()
      const task = tasks.find(item => item.id === taskId)
      if (!task) {
        setNotice('用法：/task 类型 内容。输入 /task 后可选讲解、总结、写作、学习或图表任务。')
        return { handled: true }
      }
      if (!content) {
        setNotice(`请在 /task ${taskId} 后输入内容。`)
        return { handled: true }
      }
      return { handled: false, engine, text: task.prompt(content) }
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
          const available = await localCall<string[]>('skills', undefined, controller.signal)
          setNotice(available.length ? available.join('\n') : '未找到本机 Skill。')
          break
        }
        case '/skill': {
          if (!args) throw new Error('请使用 /skill 名称，可用 /skills 查看。')
          const skill = await localCall<LocalSkill>('skill', { name: args }, controller.signal)
          loadChatSkill(sessionId, skill)
          setNotice('已加载 ' + skill.name + '，后续请求会携带该 Skill 的说明。')
          break
        }
        case '/unskill': clearChatSkills(sessionId); setNotice('已卸载当前 Skill。'); break
        default: setNotice(commands.map(([command, description]) => command + ' · ' + description).join('\n') + '\n任务使用：/task 类型 内容')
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