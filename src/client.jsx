import React, { useEffect, useRef, useState } from 'react'
import { relayMicrophone } from './microphone.js'
import { launchDescriptor, packageName } from '../protocol.js'

const panel = 'study-chat'
const tab = 'dsh-study-chat/chat'
export const name = 'study-chat'
export const inject = ['slots', 'sidebarRight', 'sidebarRightTabs', 'remote']

function ChatIcon({ size = 18 }) {
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6">
    <path d="M5 5h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H9l-5 3v-3a2 2 0 0 1-1-2V7a2 2 0 0 1 2-2Z"/>
    <path d="M7 9h10M7 13h7"/>
  </svg>
}

function Demo({ launch }) {
  const frame = useRef(null)
  const [result, setResult] = useState({ loading: true })
  useEffect(() => {
    let active = true
    launch().then(value => { if (active) setResult(value) })
    return () => { active = false }
  }, [launch])
  useEffect(() => {
    if (frame.current && result.url) return relayMicrophone(frame.current, new URL(result.url).origin)
  }, [result.url])
  if (result.loading) return <p role="status">正在打开 DeepSeek 对话…</p>
  if (result.error) return <div role="alert">
    <p>{result.error}</p>
    <button onClick={async () => { setResult({ loading: true }); setResult(await launch()) }}>重试</button>
  </div>
  return <iframe ref={frame} title="DeepSeek 对话" src={result.url}
    allow="clipboard-write" referrerPolicy="no-referrer"
    style={{ display: 'block', width: '100%', height: '100%', minHeight: 0, border: 0 }} />
}

export function apply(ctx) {
  let mounted
  let disposed = false
  const ensureRemote = () => mounted ??= ctx.remote.$mount({ package: packageName, descriptors: [launchDescriptor] })
    .then(dispose => {
      if (disposed) dispose()
      else ctx.effect(() => dispose)
    })
    .catch(error => { mounted = undefined; throw error })
  ctx.effect(() => () => { disposed = true })
  const launch = async () => {
    try {
      await ensureRemote()
      const remote = ctx.get('remote.studyChat')
      const result = await remote.launch()
      return result.ok ? { url: result.value } : { error: result.error?.message || '无法启动 DeepSeek 对话。' }
    } catch (error) {
      return { error: error.message || '无法连接 Harness Host。' }
    }
  }
  ctx.effect(() => ctx.sidebarRightTabs.register({ id: tab, kind: 'studyChat', priority: 'builtin', title: () => 'DeepSeek 对话' }))
  const register = (slot, options, view) => ctx.slots.inject(slot, () => ctx.slots.register({ name: slot, ...options }, view))
  register('sidebar.panellist', { id: panel, label: () => 'DeepSeek 对话' }, ChatIcon)
  register('main', { key: panel }, () => <Demo launch={launch} />)
  register('sidebar.right.pane.tab', { key: tab }, () => <Demo launch={launch} />)
  register('conversation.session.header.utilities', { id: panel }, () =>
    <button title="在右侧打开 DeepSeek 对话" aria-label="在右侧打开 DeepSeek 对话"
      type="button" onClick={() => ctx.sidebarRight.openTab('studyChat')}><ChatIcon /></button>)
}
