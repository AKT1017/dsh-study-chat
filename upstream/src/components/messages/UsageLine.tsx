import type { AssistantMessage } from '../../services/chat/types.js'
import { inputTokens } from '../../services/chat/turnUsage.js'
import { useSettings } from '../../services/settings.js'
import styles from './UsageLine.module.css'

export function UsageLine({ message }: { message: AssistantMessage }) {
  const locale = useSettings(state => state.locale)
  const zh = locale === 'zh-CN'
  const number = new Intl.NumberFormat(locale)
  const money = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 8 })
  if (!message.turnUsage && !message.usage && message.cliUsage?.length) return <div className={styles.line}>
    {message.cliUsage.map(item => {
      const usage = item.usage
      const count = usage && number.format(usage.input + usage.output)
      const cache = usage?.input && usage.cached !== undefined
        ? new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 1 }).format(usage.cached / usage.input)
        : '—'
      const cost = typeof item.cost === 'number' ? '≈' + money.format(item.cost) : '—'
      return <span key={item.name} title={item.model}>
        {item.name === 'claude' ? 'Claude' : 'Codex'} · {count ? count + ' Token' : '—'} · {cost} · {zh ? '命中' : 'Cache'} {cache}
        {' · '}{zh ? '上下文' : 'Context'} {usage ? number.format(usage.input) : '—'}
      </span>
    })}
  </div>
  const timing = message.assistTiming
  const secs = (ms: number) => (ms / 1000).toFixed(1) + ' s'
  const timingText = timing && [
    timing.routingMs > 0 && (zh ? '分流 ' : 'Routing ') + secs(timing.routingMs),
    timing.cliMs > 0 && 'CLI ' + secs(timing.cliMs),
    timing.firstTextMs !== undefined && (zh ? '首字 ' : 'First text ') + secs(timing.firstTextMs),
  ].filter(Boolean).join(' · ')
  const recorded = message.turnUsage
  const usage = recorded?.usage ?? message.usage
  if (!usage) return <div className={styles.line}>{zh ? '用量未返回' : 'Usage unavailable'}</div>

  const input = inputTokens(usage)
  const hit = input ? new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 1 })
    .format(usage.cache_read_input_tokens / input) : '—'
  const low = recorded?.lowUsd
  const high = recorded?.highUsd
  const cost = low === undefined || high === undefined ? '—' :
    (recorded?.partial ? '≥' : '≈') + money.format(low) + (high !== low ? '–' + money.format(high) : '')
  const context = recorded?.contextInput
  const contextLabel = context === undefined
    ? '—'
    : number.format(context) + (recorded?.contextLimit ? ' / 1M' : '')
  return (
    <div className={styles.line} aria-label={zh ? '本轮用量' : 'Turn usage'}>
      <span title={zh
        ? `输入 ${number.format(input)} · 输出 ${number.format(usage.output_tokens)}`
        : `Input ${number.format(input)} · Output ${number.format(usage.output_tokens)}`}>
        {recorded?.partial ? '≥' : ''}{number.format(input + usage.output_tokens)} Token
      </span>
      <span title={zh ? '美元估算 · 官方公开费率 · 区间表示可能适用峰时费率'
        : 'Estimated USD at public rates; ranges cover possible peak pricing'}>{cost}</span>
      <span title={zh ? `缓存命中 ${number.format(usage.cache_read_input_tokens)} / ${number.format(input)} 输入 Token`
        : `Cache hits ${number.format(usage.cache_read_input_tokens)} / ${number.format(input)} input tokens`}>
        {zh ? '命中' : 'Cache'} {hit}
      </span>
      <span title={zh ? '最近一次模型请求开始时的输入上下文，不含本次输出和后续工具追加'
        : 'Input context at the start of the latest request, before output and later tool additions'}>
        {zh ? '上下文' : 'Context'} {contextLabel}
      </span>
      {timing && <span title={timingText}>{secs(timing.totalMs)}</span>}
    </div>
  )
}
