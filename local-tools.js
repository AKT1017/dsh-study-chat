import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { readdir, readFile, realpath, stat, mkdtemp, rm } from 'node:fs/promises'
import { homedir, tmpdir } from 'node:os'
import { delimiter, join, relative, isAbsolute } from 'node:path'

const windows = process.platform === 'win32'
const home = homedir()
const skillRoots = ['.agents', '.claude', '.codex', '.dsh'].map(dir => join(home, dir, 'skills'))
const validName = /^[\p{L}\p{N}_.-]{1,100}$/u
const limit = 1_000_000
const pathDirs = () => (process.env.PATH || '').split(delimiter).filter(isAbsolute)

async function findCli(name) {
  const dirs = pathDirs()
  if (windows && name === 'codex' && process.env.LOCALAPPDATA) {
    const root = join(process.env.LOCALAPPDATA, 'OpenAI', 'Codex', 'bin')
    dirs.push(...await readdir(root).then(list => list.map(dir => join(root, dir))).catch(() => []))
  }
  const executables = dirs.map(dir => join(dir, name + (windows ? '.exe' : '')))
  if (windows && name === 'claude') {
    const npm = join(process.env.APPDATA || home, 'npm')
    executables.push(join(npm, 'node_modules', '@anthropic-ai', 'claude-code', 'bin', 'claude.exe'))
  }
  if (windows && name === 'codex') {
    const npm = join(process.env.APPDATA || home, 'npm')
    executables.push(join(npm, 'node_modules', '@openai', 'codex', 'vendor', 'x86_64-pc-windows-msvc', 'codex', 'codex.exe'))
  }
  return executables.find(file => existsSync(file))
}

function run(executable, args, input, cwd, signal, timeout = 150_000) {
  return new Promise((resolve, reject) => {
    const stop = AbortSignal.any([signal, AbortSignal.timeout(timeout)])
    const env = { ...process.env, NO_COLOR: '1' }
    delete env.CLAUDECODE
    delete env.CODEX_THREAD_ID
    delete env.CODEX_SANDBOX
    const child = spawn(executable, args, { cwd, env, windowsHide: true, signal: stop, stdio: ['pipe', 'pipe', 'pipe'] })
    let stdout = ''
    let stderr = ''
    for (const [stream, append] of [
      [child.stdout, chunk => { stdout += chunk }],
      [child.stderr, chunk => { stderr += chunk }],
    ]) {
      stream.setEncoding('utf8')
      stream.on('data', chunk => {
        append(chunk)
        if (stdout.length + stderr.length > limit) {
          child.kill()
          reject(new Error('CLI 输出超过限制。'))
        }
      })
    }
    child.stdin.on('error', () => {})
    child.stdin.end(input)
    child.once('error', error => reject(stop.aborted ? new Error('CLI 已取消或超时。') : error))
    child.once('close', code => resolve({ code, stdout, stderr }))
  })
}

async function status(name, signal) {
  const executable = await findCli(name)
  if (!executable) return { name, installed: false, authenticated: false }
  const args = name === 'codex' ? ['login', 'status'] : ['auth', 'status']
  try {
    const result = await run(executable, args, '', tmpdir(), signal, 7000)
    let authenticated = result.code === 0
    if (name === 'claude') authenticated = JSON.parse(result.stdout).loggedIn === true
    return { name, installed: true, authenticated }
  } catch {
    return { name, installed: true, authenticated: null }
  }
}

function codexResult(result) {
  let answer = ''
  let usage
  let model
  let searches = 0
  for (const line of result.stdout.split(/\r?\n/)) {
    let data
    try { data = JSON.parse(line) } catch { continue }
    if (data.type === 'item.completed' && data.item?.type === 'agent_message') answer = data.item.text
    if (data.type === 'turn.completed') usage = data.usage
    if (data.type === 'item.completed' && data.item?.type === 'web_search') searches++
    if (typeof data.model === 'string') model = data.model
  }
  return {
    answer, model, searches,
    usage: usage && {
      input: usage.input_tokens,
      cached: usage.cached_input_tokens,
      output: usage.output_tokens,
    },
  }
}

function claudeResult(result) {
  const events = result.stdout.split(/\r?\n/).flatMap(line => {
    try { return [JSON.parse(line)] } catch { return [] }
  })
  const data = events.findLast(event => event.type === 'result') ?? {}
  const ids = new Set(events.flatMap(event => event.type === 'assistant'
    ? (event.message?.content ?? []).filter(block => block.type === 'tool_use' && block.name === 'WebSearch').map(block => block.id)
    : []))
  if (data.is_error) return { answer: '', authFailed: /not logged in|authentication|please run \/login/i.test(data.result || '') }
  const usage = data.usage
  return {
    answer: data.result,
    model: Object.keys(data.modelUsage || {})[0],
    cost: data.total_cost_usd,
    searches: Math.max(ids.size, data.usage?.server_tool_use?.web_search_requests ?? 0),
    usage: usage && {
      input: usage.input_tokens + (usage.cache_read_input_tokens || 0) + (usage.cache_creation_input_tokens || 0),
      cached: usage.cache_read_input_tokens || 0,
      output: usage.output_tokens,
    },
  }
}

async function ask(name, prompt, signal, seconds, fast, web) {
  const executable = await findCli(name)
  if (!executable) throw new Error(name + ' CLI 未安装或无法定位。')
  const started = Date.now()
  const cwd = await mkdtemp(join(tmpdir(), 'dsh-chat-cli-'))
  const args = name === 'codex'
    ? ['-a', 'never', ...(fast ? ['-c', 'model_reasoning_effort="low"'] : []), '-c', web ? 'web_search="live"' : 'web_search="disabled"', 'exec', '--ephemeral', '--ignore-user-config', '--ignore-rules', '--skip-git-repo-check',
      '--sandbox', 'read-only', '--disable', 'shell_tool', '--disable', 'unified_exec', '--disable', 'plugins', '--json', '-']
    : ['-p', '--output-format', 'stream-json', '--verbose', '--no-session-persistence', '--disable-slash-commands',
      '--strict-mcp-config', '--setting-sources', 'user', '--settings', JSON.stringify({ disableAllHooks: true }),
      ...(web ? ['--tools', 'WebSearch,WebFetch', '--allowedTools', 'WebSearch,WebFetch'] : ['--tools', '']),
      '--max-turns', web ? '3' : '1', ...(fast ? ['--effort', 'low'] : [])]
  try {
    const result = await run(executable, args, prompt, cwd, signal, seconds * 1000)
    let parsed
    try { parsed = name === 'codex' ? codexResult(result) : claudeResult(result) } catch {}
    if (parsed?.authFailed) throw new Error('Claude Code 的非交互请求未登录，请在本机运行 claude auth login。')
    if (result.code !== 0 || !parsed?.answer?.trim()) {
      throw new Error(name + ' CLI 未返回回答，请检查登录、额度和该 CLI 的运行状态。')
    }
    return { name, ...parsed, elapsedMs: Date.now() - started }
  } finally {
    const resolved = await realpath(cwd).catch(() => '')
    const base = await realpath(tmpdir())
    if (resolved && /^dsh-chat-cli-[^/\\]+$/.test(relative(base, resolved))) {
      await rm(resolved, { recursive: true, force: true }).catch(() => {})
    }
  }
}

async function listSkills() {
  const roots = await Promise.all(skillRoots.map(async root => ({ root, entries: await readdir(root).catch(() => []) })))
  const skills = new Map()
  for (const { root, entries } of roots) {
    for (const name of entries) {
      if (validName.test(name) && name !== '.' && name !== '..' && !skills.has(name)
        && existsSync(join(root, name, 'SKILL.md'))) skills.set(name, root)
    }
  }
  return skills
}

async function readSkill(name) {
  if (typeof name !== 'string' || !validName.test(name) || name === '.' || name === '..') throw new Error('Skill 名称无效。')
  const root = (await listSkills()).get(name)
  if (!root) throw new Error('找不到该 Skill。请用 /skills 查看本机列表。')
  const base = await realpath(root)
  const file = await realpath(join(base, name, 'SKILL.md'))
  const path = relative(base, file)
  if (!path || path.startsWith('..') || isAbsolute(path)) throw new Error('Skill 指向技能目录之外。')
  const info = await stat(file)
  if (!info.isFile() || info.size > 96_000) throw new Error('Skill 文件超过可加载上限。')
  return { name, text: await readFile(file, 'utf8') }
}

export async function localTools(path, payload, signal) {
  if (path === '/local/status') return Promise.all(['claude', 'codex'].map(name => status(name, signal)))
  if (path === '/local/skills') return Array.from((await listSkills()).keys()).sort()
  if (path === '/local/skill') return readSkill(payload?.name)
  const { engine, prompt } = payload ?? {}
  if (!['claude', 'codex', 'both'].includes(engine) || typeof prompt !== 'string' || !prompt.trim() || prompt.length > 240_000) {
    throw new Error('处理器或输入无效。')
  }
  const engines = engine === 'both' ? ['claude', 'codex'] : [engine]
  const fast = payload?.fast === true
  const web = payload?.web === true
  const seconds = Math.max(12, Math.min(150, Number.isInteger(payload?.seconds) ? payload.seconds : 75))
  const started = Date.now()
  const results = await Promise.allSettled(engines.map(name => ask(name, prompt, signal, seconds, fast, web)))
  return results.map((result, index) => result.status === 'fulfilled'
    ? result.value
    : { name: engines[index], error: result.reason.message, elapsedMs: Date.now() - started })
}
