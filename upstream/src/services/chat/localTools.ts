import { useSyncExternalStore } from 'react'
import { API_ORIGIN } from '../api/client.js'
import type { Message } from './types.js'

export type CliEngine = 'claude' | 'codex' | 'both'
export type Engine = 'deepseek' | 'auto' | CliEngine
export type CliReply = {
  name: 'claude' | 'codex'
  answer?: string
  model?: string
  error?: string
  cost?: number
  elapsedMs?: number
  searches?: number
  status?: 'skipped' | 'timeout'
  usage?: { input: number; cached?: number; output: number }
}
export type LocalSkill = { name: string; text: string }
export type ToolStatus = { name: string; installed: boolean; authenticated: boolean | null }
export type CompactedContext = { ids: string[]; summary: string }
export const backendNames = {
  auto: '自动', deepseek: '直接回答', claude: 'Claude Code', codex: 'Codex', both: 'Claude + Codex',
}
const routeKey = 'dsh-chat:default-engine'
const routes: Engine[] = ['auto', 'deepseek', 'claude', 'codex', 'both']
const routeEvent = 'dsh-chat:route-change'

export function isEngine(value: string | null): value is Engine {
  return routes.includes(value as Engine)
}

export function getEngine(): Engine {
  try {
    const value = localStorage.getItem(routeKey)
    return isEngine(value) ? value : 'auto'
  } catch {
    return 'auto'
  }
}

export function setEngine(value: Engine) {
  localStorage.setItem(routeKey, value)
  window.dispatchEvent(new Event(routeEvent))
}

const subscribeRoute = (callback: () => void) => {
  window.addEventListener(routeEvent, callback)
  window.addEventListener('storage', callback)
  return () => {
    window.removeEventListener(routeEvent, callback)
    window.removeEventListener('storage', callback)
  }
}
export const useEngine = () => useSyncExternalStore(subscribeRoute, getEngine)

export async function localCall<T>(action: string, body?: object, signal?: AbortSignal): Promise<T> {
  const response = await fetch(API_ORIGIN + '/local/' + action, {
    ...(body && { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
    signal,
  })
  const data = await response.json()
  if (!response.ok) throw new Error(data.error?.message || '本地处理失败。')
  return data as T
}

export function transcript(messages: Message[]) {
  return messages.map(message => {
    const text = message.role === 'user' ? message.content : message.blocks.flatMap(block =>
      block.type === 'text' && !block.isTemplate ? [block.text] : []).join('\n')
    return (message.role === 'user' ? '用户：' : '助手：') + text
  }).join('\n\n')
}

export function contextAfterCompaction(history: Message[], compacted?: CompactedContext) {
  const applies = compacted && compacted.ids.every((id, index) => history[index]?.id === id)
  return {
    history: applies ? history.slice(compacted.ids.length) : history,
    summary: applies ? compacted.summary : '',
  }
}

export function contextNotes(summary: string, skills: LocalSkill[]) {
  return [
    summary && '先前对话摘要（仅作上下文）：\n' + summary,
    ...skills.map(skill => '用户为当前对话加载的技能：' + skill.name + '\n' + skill.text),
  ].filter(Boolean).join('\n\n')
}
