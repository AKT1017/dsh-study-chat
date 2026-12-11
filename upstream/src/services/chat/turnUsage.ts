import type { MessageUsage } from '../api/types.js'

export type TurnUsage = {
  usage: MessageUsage
  contextInput?: number
  contextLimit?: number
  lowUsd?: number
  highUsd?: number
  partial?: boolean
}

const prices = {
  flash: { hit: 0.003, miss: 0.15, output: 0.6 },
  pro: { hit: 0.022, miss: 0.66, output: 1.98 },
}

export const inputTokens = (usage: MessageUsage) =>
  usage.input_tokens + usage.cache_read_input_tokens + usage.cache_creation_input_tokens

export function measureRequest(
  usage: MessageUsage,
  initial: MessageUsage | undefined,
  model: string,
  startedAt: number,
  partial = false
): TurnUsage {
  const family = /^deepseek-(v4(?:\.1)?-)?flash(?:-|$)/i.test(model)
    ? 'flash'
    : /^deepseek-v4-pro(?:-|$)/i.test(model) ? 'pro' : undefined
  const rate = family && prices[family]
  const date = new Date(startedAt)
  const day = date.getUTCDay()
  const minute = date.getUTCHours() * 60 + date.getUTCMinutes()
  // On weekdays these windows may be peak. Chinese public holidays use off-peak rates.
  const mayBePeak = day >= 1 && day <= 5 && ((minute >= 60 && minute < 240) || (minute >= 360 && minute < 600))
  const lowUsd = rate
    ? (usage.cache_read_input_tokens * rate.hit +
      (usage.input_tokens + usage.cache_creation_input_tokens) * rate.miss +
      usage.output_tokens * rate.output) / 1_000_000
    : undefined
  return {
    usage,
    contextInput: initial && inputTokens(initial),
    contextLimit: family ? 1_000_000 : undefined,
    lowUsd,
    highUsd: lowUsd === undefined ? undefined : lowUsd * (mayBePeak ? 2 : 1),
    partial,
  }
}

export function combineRequests(previous: TurnUsage | undefined, latest: TurnUsage): TurnUsage {
  if (!previous) return latest
  const before = previous.usage
  const after = latest.usage
  return {
    ...latest,
    usage: {
      input_tokens: before.input_tokens + after.input_tokens,
      cache_read_input_tokens: before.cache_read_input_tokens + after.cache_read_input_tokens,
      cache_creation_input_tokens: before.cache_creation_input_tokens + after.cache_creation_input_tokens,
      output_tokens: before.output_tokens + after.output_tokens,
    },
    lowUsd: previous.lowUsd === undefined || latest.lowUsd === undefined ? undefined : previous.lowUsd + latest.lowUsd,
    highUsd: previous.highUsd === undefined || latest.highUsd === undefined ? undefined : previous.highUsd + latest.highUsd,
    partial: previous.partial || latest.partial,
  }
}
