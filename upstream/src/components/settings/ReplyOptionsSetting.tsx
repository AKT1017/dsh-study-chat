import { useEffect, useState } from 'react'
import { localCall } from '../../services/chat/localTools.js'
import { setReplyOptions, useReplyOptions, type AnswerModel } from '../../services/chat/replyOptions.js'
import type { CustomConfig } from '../../services/chat/customReply.js'
import styles from './LocalToolsSetting.module.css'

const empty: CustomConfig = { endpoint: '', model: '', hasKey: false }

export function ReplyOptionsSetting() {
  const settings = useReplyOptions()
  const [custom, setCustom] = useState(empty)
  const [key, setKey] = useState('')
  const [pending, setPending] = useState(false)
  const [feedback, setFeedback] = useState('')
  useEffect(() => {
    const controller = new AbortController()
    if (settings.model !== 'custom') return
    localCall<CustomConfig>('custom-config', undefined, controller.signal)
      .then(setCustom).catch(error => { if (!controller.signal.aborted) setFeedback(error.message) })
    return () => controller.abort()
  }, [settings.model])
  const save = async (clearKey = false) => {
    setPending(true)
    setFeedback('')
    try {
      setCustom(await localCall<CustomConfig>('custom-config', { endpoint: custom.endpoint, model: custom.model, key, clearKey }))
      setKey('')
      setFeedback('兼容 API 配置已保存。')
    } catch (error) {
      setFeedback(error instanceof Error ? error.message : '保存失败。')
    } finally { setPending(false) }
  }
  return <section className={styles.section} aria-label="回答模型与自动模式">
    <label>最终回答模型 <select value={settings.model} onChange={event => {
      setFeedback('')
      setReplyOptions({ model: event.target.value as AnswerModel })
    }}>
      <option value="deepseek-flash">DeepSeek Flash（默认）</option>
      <option value="deepseek-v4-pro">DeepSeek V4 Pro</option>
      <option value="custom">OpenAI 兼容 API</option>
    </select></label>
    {settings.model === 'custom' && <>
      <label className={styles.field}>接口地址 <input type="url" placeholder="https://example.com/v1"
        value={custom.endpoint} onChange={event => setCustom({ ...custom, endpoint: event.target.value })} /></label>
      <label className={styles.field}>模型名称 <input value={custom.model}
        onChange={event => setCustom({ ...custom, model: event.target.value })} /></label>
      <label className={styles.field}>API Key <input autoComplete="off" type="password"
        placeholder={custom.hasKey ? '已保存，留空保留' : '服务要求鉴权时填写'}
        value={key} onChange={event => setKey(event.target.value)} /></label>
      <div className={styles.status}>
        <button type="button" disabled={pending} onClick={() => void save()}>保存兼容接口</button>
        {custom.hasKey && <button type="button" disabled={pending} onClick={() => void save(true)}>移除 Key</button>}
      </div>
      {feedback && <div role="status">{feedback}</div>}
    </>}
    <label>最大输出 <select value={settings.maxTokens} onChange={event => setReplyOptions({ maxTokens: Number(event.target.value) })}>
      <option value="0">模型默认</option>
      {[1024, 2048, 4096, 8192, 16384, 32768].map(tokens => <option key={tokens} value={tokens}>{tokens.toLocaleString()} Token</option>)}
    </select></label>
    <label>CLI 等待上限 <select value={settings.cliSeconds} onChange={event => setReplyOptions({ cliSeconds: Number(event.target.value) })}>
      {[20, 40, 60].map(seconds => <option key={seconds} value={seconds}>{seconds} 秒</option>)}
    </select></label>
    <div className={styles.status}>
      <label><input type="checkbox" checked={settings.allowClaude}
        onChange={event => setReplyOptions({ allowClaude: event.target.checked })} /> 自动模式可用 Claude</label>
      <label><input type="checkbox" checked={settings.allowCodex}
        onChange={event => setReplyOptions({ allowCodex: event.target.checked })} /> 自动模式可用 Codex</label>
      <label><input type="checkbox" checked={settings.includeHistory}
        onChange={event => setReplyOptions({ includeHistory: event.target.checked })} /> 向 CLI 附带对话历史</label>
    </div>
  </section>
}
