import { useEffect, useState } from 'react'
import type { AssistantMessage } from '../../services/chat/types.js'
import styles from './AssistantMessage.module.css'

export function AssistStatus({ message }: { message: AssistantMessage }) {
  const [seconds, setSeconds] = useState(0)
  useEffect(() => {
    const timer = setInterval(() => setSeconds(Math.max(0, Math.floor((Date.now() - message.createdAt) / 1000))), 1000)
    return () => clearInterval(timer)
  }, [message.createdAt])
  const names = message.assistingNames ?? []
  const completed = message.cliUsage?.length ?? 0
  const line = message.assistStage === 'routing' ? '正在选择协助方式'
    : message.assistStage === 'consulting'
      ? '正在等待 ' + names.join('、') + (names.length > 1 ? '（' + completed + '/' + names.length + ' 已返回）' : '')
      : '正在汇总答案'
  return <div className={styles.notice}>
    <span role="status">{line}…</span><span aria-hidden="true">{seconds} 秒</span>
  </div>
}
