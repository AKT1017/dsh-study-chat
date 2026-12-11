import { randomBytes } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { localTools } from './local-tools.js'

const host = '127.0.0.1'
const api = 'https://api.deepseek.com'
const assets = {
  '/': ['demo.html', 'text/html; charset=utf-8'],
  '/demo.js': ['demo.js', 'text/javascript; charset=utf-8'],
  '/demo.css': ['demo.css', 'text/css; charset=utf-8'],
}
const allowed = {
  GET: /^\/(?:models|anthropic\/v1\/files\/[a-zA-Z0-9_-]+(?:\/content)?)$/,
  POST: /^\/(?:anthropic\/v1\/(?:messages|files)|v1\/tools\/(?:tts|asr))$/,
  DELETE: /^\/anthropic\/v1\/files\/[a-zA-Z0-9_-]+$/,
}
const maxBytes = 64 * 1024 * 1024

function fail(response, status, message) {
  response.writeHead(status, { 'content-type': 'application/json; charset=utf-8' })
  response.end(JSON.stringify({ error: { message } }))
}

export function createDemoServer(resolveKey, request = fetch, port = 43187, custom) {
  const origin = 'http://' + host + ':' + port
  const prefix = '/' + randomBytes(32).toString('hex')
  let ready
  const server = createServer(async (incoming, outgoing) => {
    const abort = new AbortController()
    outgoing.on('close', () => abort.abort())
    outgoing.setHeader('Cache-Control', 'no-store')
    outgoing.setHeader('Referrer-Policy', 'no-referrer')
    outgoing.setHeader('X-Content-Type-Options', 'nosniff')
    try {
      if (incoming.headers.host !== host + ':' + port || !incoming.url?.startsWith(prefix + '/')) {
        fail(outgoing, 404, '页面不存在。')
        return
      }
      const url = new URL(incoming.url, origin)
      const path = url.pathname.slice(prefix.length)
      const asset = incoming.method === 'GET' && Object.hasOwn(assets, path) ? assets[path] : null
      if (asset) {
        const [file, type] = asset
        const data = await readFile(new URL('./dist/' + file, import.meta.url))
        outgoing.setHeader('Content-Security-Policy', "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self' data:; img-src 'self' data: blob: https:; media-src 'self' blob:; connect-src 'self'; worker-src 'self' blob:; base-uri 'none'; form-action 'none'")
        outgoing.writeHead(200, { 'content-type': type })
        outgoing.end(data)
        return
      }
      const queryLocal = incoming.method === 'GET' && ['/local/status', '/local/skills', '/local/custom-config'].includes(path)
      const invokeLocal = incoming.method === 'POST' && ['/local/skill', '/local/run', '/local/custom-config', '/local/custom-chat'].includes(path)
      if (queryLocal || invokeLocal) {
        try {
          let payload
          if (invokeLocal) {
            if (incoming.headers.origin !== origin || !incoming.headers['content-type']?.startsWith('application/json')) {
              fail(outgoing, 403, '请求来源无效。')
              return
            }
            let bytes = 0
            const chunks = []
            for await (const chunk of incoming) {
              bytes += chunk.length
              if (bytes > 1_100_000) { fail(outgoing, 413, '本地请求过大。'); return }
              chunks.push(chunk)
            }
            payload = JSON.parse(Buffer.concat(chunks).toString('utf8'))
          }
          if (path.startsWith('/local/custom-') && !custom) {
            fail(outgoing, 503, '兼容 API 服务不可用。')
            return
          }
          if (path === '/local/custom-chat') {
            const result = await custom.run(payload, abort.signal)
            if (!result.body || !result.headers.get('content-type')?.includes('text/event-stream')) {
              await result.body?.cancel()
              fail(outgoing, 502, '兼容 API 未返回流式响应。')
              return
            }
            outgoing.writeHead(200, { 'content-type': 'text/event-stream; charset=utf-8' })
            await pipeline(Readable.fromWeb(result.body), outgoing)
            return
          }
          const result = path === '/local/custom-config'
            ? invokeLocal ? await custom.set(payload) : await custom.get()
            : await localTools(path, payload, abort.signal)
          outgoing.writeHead(200, { 'content-type': 'application/json; charset=utf-8' })
          outgoing.end(JSON.stringify(result))
        } catch (error) {
          if (!outgoing.destroyed && !outgoing.headersSent) fail(outgoing, 400, error.message)
        }
        return
      }
      if (!Object.hasOwn(allowed, incoming.method) || !allowed[incoming.method].test(path)) {
        fail(outgoing, 404, '接口不存在。')
        return
      }
      const declaredLength = Number(incoming.headers['content-length'] || 0)
      if (declaredLength > maxBytes) {
        fail(outgoing, 413, '请求超过 64 MB。')
        return
      }
      const key = await resolveKey()
      if (!key) {
        fail(outgoing, 401, '请先在 Harness 的模型设置中配置 DeepSeek API Key。')
        return
      }
      const headers = { authorization: 'Bearer ' + key, 'x-api-key': key }
      for (const name of ['content-type', 'accept', 'anthropic-beta', 'anthropic-version']) {
        if (typeof incoming.headers[name] === 'string') headers[name] = incoming.headers[name]
      }
      let bytes = 0
      async function* limitedBody() {
        for await (const chunk of incoming) {
          bytes += chunk.length
          if (bytes > maxBytes) throw new Error('request too large')
          yield chunk
        }
      }
      const result = await request(api + path + url.search, {
        method: incoming.method,
        headers,
        signal: abort.signal,
        redirect: 'error',
        ...(incoming.method === 'POST' ? { body: limitedBody(), duplex: 'half' } : {}),
      })
      const type = result.headers.get('content-type') || 'application/octet-stream'
      // API text and attachments must never be interpreted as documents at the demo's origin.
      outgoing.writeHead(result.status, { 'content-type': /^(?:text\/event-stream|application\/json|audio\/)/i.test(type) ? type : 'application/octet-stream' })
      if (!result.body) outgoing.end()
      else await pipeline(Readable.fromWeb(result.body), outgoing)
    } catch {
      if (outgoing.destroyed) return
      if (outgoing.headersSent) outgoing.destroy()
      else fail(outgoing, 502, '无法从 Harness 连接 DeepSeek。')
    }
  })

  return {
    launch() {
      ready ??= new Promise((resolve, reject) => {
        const failed = () => {
          ready = undefined
          reject(new Error('DeepSeek 对话的本地端口 ' + port + ' 不可用。'))
        }
        server.once('error', failed)
        server.listen(port, host, () => {
          server.removeListener('error', failed)
          resolve(origin + prefix + '/')
        })
      })
      return ready
    },
    close() {
      server.close()
      server.closeAllConnections()
    },
  }
}
