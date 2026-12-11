import { useSyncExternalStore } from 'react'
import type { ChatModel } from '../api/types.js'

export type AnswerModel = ChatModel | 'custom'
type Options = {
  model: AnswerModel
  maxTokens: number
  allowClaude: boolean
  allowCodex: boolean
  includeHistory: boolean
  cliSeconds: number
  cliWebSearch: boolean
}
const key = 'dsh-chat:reply-options.v1'
const defaults: Options = {
  model: 'deepseek-flash', maxTokens: 0, allowClaude: true, allowCodex: true, includeHistory: true,
  cliSeconds: 40, cliWebSearch: true,
}
const variants = ['deepseek-flash', 'deepseek-v4-pro', 'custom']
const subscribers = new Set<() => void>()
function read(): Options {
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? '{}')
    return {
      model: variants.includes(saved.model) ? saved.model : defaults.model,
      maxTokens: Number.isInteger(saved.maxTokens) && saved.maxTokens >= 0 && saved.maxTokens <= 32768 ? saved.maxTokens : 0,
      allowClaude: saved.allowClaude !== false,
      allowCodex: saved.allowCodex !== false,
      includeHistory: saved.includeHistory !== false,
      cliSeconds: [20, 40, 60].includes(saved.cliSeconds) ? saved.cliSeconds : defaults.cliSeconds,
      cliWebSearch: saved.cliWebSearch !== false,
    }
  } catch { return defaults }
}
let current = read()
const publish = () => { for (const callback of subscribers) callback() }
const subscribe = (callback: () => void) => {
  subscribers.add(callback)
  return () => { subscribers.delete(callback) }
}
export const replyOptions = () => current
export const useReplyOptions = () => useSyncExternalStore(subscribe, replyOptions)
export function setReplyOptions(patch: Partial<Options>) {
  current = { ...current, ...patch }
  try { localStorage.setItem(key, JSON.stringify(current)) } catch {}
  publish()
}
window.addEventListener('storage', event => {
  if (event.key === key) { current = read(); publish() }
})
