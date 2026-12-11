import type { CliReply } from '../../services/chat/localTools.js'
import { useSettings } from '../../services/settings.js'
import { Markdown } from '../markdown/Markdown.js'
import styles from './CliSources.module.css'

export function CliSources({ items, messageId }: { items: CliReply[]; messageId: string }) {
  const locale = useSettings(state => state.locale)
  const zh = locale === 'zh-CN'
  const number = new Intl.NumberFormat(locale)
  const money = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 8 })
  const percent = new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 1 })
  return <details className={styles.sources}>
    <summary>{zh ? '查看 CLI 原文和用量' : 'CLI answers and usage'} · {items.length}</summary>
    {items.map(item => {
      const usage = item.usage
      const hit = usage?.input && usage.cached !== undefined ? percent.format(usage.cached / usage.input) : '—'
      return <details key={item.name} className={styles.item}>
        <summary>
          <strong>{item.name === 'claude' ? 'Claude Code' : 'Codex'}</strong>
          {item.model && <span>{item.model}</span>}
          {usage && <span>{number.format(usage.input + usage.output)} Token</span>}
          {item.elapsedMs !== undefined && <span>{(item.elapsedMs / 1000).toFixed(1)} s</span>}
          {!!item.searches && <span>{zh ? '网页搜索' : 'Web searches'} {item.searches}</span>}
          {item.error && <span>{item.status === 'skipped' ? (zh ? '已结束等待' : 'Wait ended')
            : item.status === 'timeout' ? (zh ? '超时' : 'Timed out') : (zh ? '调用失败' : 'Unavailable')}</span>}
        </summary>
        <div className={styles.usage}>
          <span>{zh ? '输入' : 'Input'} {usage ? number.format(usage.input) : '—'}</span>
          <span>{zh ? '输出' : 'Output'} {usage ? number.format(usage.output) : '—'}</span>
          <span>{zh ? '缓存命中' : 'Cache'} {hit}</span>
          <span>{zh ? '费用' : 'Cost'} {typeof item.cost === 'number' ? '≈' + money.format(item.cost) : '—'}</span>
        </div>
        {item.answer && <Markdown content={item.answer} loading={false}
          cacheKey={messageId + '-' + item.name} disableLink />}
        {item.error && <p>{item.error}</p>}
        {!item.answer && !item.error && <p>{zh ? '此历史记录仅保存了用量。' : 'Only usage was saved for this reply.'}</p>}
      </details>
    })}
  </details>
}
