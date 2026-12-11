import { useEffect, useState } from 'react'
import { isEngine, localCall, setEngine, useEngine, type ToolStatus } from '../../services/chat/localTools.js'
import { backendNames } from '../chatInput/useSlashCommands.js'
import styles from './LocalToolsSetting.module.css'

export function LocalToolsSetting() {
  const engine = useEngine()
  const [tools, setTools] = useState<ToolStatus[]>()
  const [refresh, setRefresh] = useState(0)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    const controller = new AbortController()
    setFailed(false)
    localCall<ToolStatus[]>('status', undefined, controller.signal)
      .then(setTools).catch(() => { if (!controller.signal.aborted) setFailed(true) })
    return () => controller.abort()
  }, [refresh])
  return <section className={styles.section} aria-label="本地 CLI">
    <label>默认 CLI 协助模式 <select value={engine} onChange={event => {
      const value = event.target.value
      if (isEngine(value)) setEngine(value)
    }}>
      {Object.entries(backendNames).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
    </select></label>
    <div className={styles.status}>
      {tools?.map(tool => <span key={tool.name}>{tool.name} · {tool.authenticated === true ? '已登录' :
        !tool.installed ? '未安装' : tool.authenticated === false ? '未登录' : '状态未知'}</span>)}
      {!tools && !failed && <span>正在检测 CLI…</span>}
      {failed && <span>检测失败</span>}
      <button type="button" onClick={() => { setTools(undefined); setRefresh(value => value + 1) }}>重新检测</button>
    </div>
  </section>
}
