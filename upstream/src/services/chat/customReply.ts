import { API_ORIGIN } from '../api/client.js'
import type { MessageStreamEvent, MessageUsage } from '../api/types.js'
import { readServerSentEvents } from '../api/sse.js'

export type CustomConfig = { endpoint: string; model: string; hasKey: boolean }
type TextMessage = { role: 'system' | 'assistant' | 'user'; content: string }

export async function* streamCustomReply(
  messages: TextMessage[], maxTokens: number, signal: AbortSignal
): AsyncGenerator<MessageStreamEvent> {
  const response = await fetch(API_ORIGIN + '/local/custom-chat', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ messages, maxTokens }), signal,
  })
  if (!response.ok) {
    const row = await response.json().catch(() => null)
    throw new Error(row?.error?.message || '兼容 API 请求失败。')
  }
  if (!response.body || !response.headers.get('content-type')?.includes('text/event-stream')) {
    throw new Error('兼容 API 未返回 OpenAI Chat Completions 流。')
  }
  let opened = false
  let ended = false
  let done = false
  let exceeded = false
  let usage: MessageUsage | undefined
  for await (const event of readServerSentEvents(response.body, signal)) {
    if (event.data.trim() === '[DONE]') { done = true; break }
    const row = JSON.parse(event.data)
    if (row.error) throw new Error('兼容 API 在流中返回错误。')
    if (!opened) {
      opened = true
      yield { type: 'message_start', message: { id: row.id || '', model: row.model || 'custom' } }
      yield { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } }
    }
    if (typeof row.usage?.prompt_tokens === 'number' && typeof row.usage?.completion_tokens === 'number') {
      const cached = Math.min(row.usage.prompt_tokens, Math.max(0, row.usage.prompt_tokens_details?.cached_tokens ?? 0))
      usage = {
        input_tokens: row.usage.prompt_tokens - cached, cache_read_input_tokens: cached,
        cache_creation_input_tokens: 0, output_tokens: row.usage.completion_tokens,
      }
    }
    const choice = row.choices?.[0]
    if (typeof choice?.delta?.content === 'string') {
      yield { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: choice.delta.content } }
    }
    if (choice?.finish_reason) {
      ended = true
      exceeded = choice.finish_reason === 'length'
    }
  }
  if (!opened || (!ended && !done)) throw new Error('兼容 API 的流中途断开。')
  yield { type: 'content_block_stop', index: 0 }
  yield { type: 'message_delta', delta: { stop_reason: exceeded ? 'max_tokens' : 'end_turn', stop_sequence: null }, usage }
  yield { type: 'message_stop' }
}
