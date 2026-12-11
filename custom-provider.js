const reference = 'DSH_STUDY_CHAT_COMPAT_PROVIDER'
const clean = value => typeof value === 'string' ? value.trim() : ''

export function endpointFor(value) {
  const url = new URL(value)
  const isLoopback = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
  if ((url.protocol !== 'https:' && !(isLoopback && url.protocol === 'http:')) ||
      url.username || url.password || url.hash || url.search || url.pathname.includes('//')) {
    throw new Error('请输入 HTTPS API 地址。本机地址可以使用 HTTP。')
  }
  const suffix = url.pathname.replace(/\/+$/, '')
  url.pathname = suffix.endsWith('/chat/completions') ? suffix : suffix + '/chat/completions'
  return url.href
}

export function customProvider(credentials, request = fetch) {
  async function config() {
    const record = await credentials.resolve(reference)
    if (!record?.value) return null
    try { return JSON.parse(record.value) } catch { return null }
  }
  const publicView = stored => ({
    endpoint: stored?.endpoint || '', model: stored?.model || '', hasKey: Boolean(stored?.key),
  })
  return {
    async get() { return publicView(await config()) },
    async set(input) {
      const endpoint = endpointFor(clean(input?.endpoint))
      const model = clean(input?.model)
      const key = clean(input?.key)
      if (!model || model.length > 180 || /[\x00-\x1f]/.test(model) || key.length > 4096 || /[\x00-\x1f]/.test(key)) {
        throw new Error('请填写有效的模型名称和 API Key。')
      }
      const existing = await config()
      const stored = { endpoint, model, key: input?.clearKey === true ? '' : key || (existing?.endpoint === endpoint ? existing.key : '') }
      await credentials.set(reference, JSON.stringify(stored))
      return publicView(stored)
    },
    async run(input, signal) {
      const stored = await config()
      if (!stored) throw new Error('请先在设置中保存兼容 API 地址和模型。')
      const messages = input?.messages
      if (!Array.isArray(messages) || !messages.length || messages.some(row =>
        !row || !['system', 'assistant', 'user'].includes(row.role) || typeof row.content !== 'string')) {
        throw new Error('兼容 API 目前只接收文本消息。')
      }
      const headers = { 'content-type': 'application/json', accept: 'text/event-stream' }
      if (stored.key) headers.authorization = 'Bearer ' + stored.key
      const maxTokens = Number.isInteger(input?.maxTokens) && input.maxTokens > 0 && input.maxTokens <= 32768
        ? input.maxTokens : undefined
      const response = await request(endpointFor(stored.endpoint), {
        method: 'POST', headers, signal, redirect: 'error',
        body: JSON.stringify({
          model: stored.model, messages, stream: true, stream_options: { include_usage: true },
          ...(maxTokens && { max_tokens: maxTokens }),
        }),
      })
      if (!response.ok) {
        await response.body?.cancel()
        throw new Error('兼容 API 返回 HTTP ' + response.status + '。请核对模型、地址和凭证。')
      }
      return response
    },
  }
}
