import { customProvider } from './custom-provider.js'
import { createDemoServer } from './proxy.js'

export const name = 'study-chat'
export const inject = ['credentials', 'settings']

export function apply(ctx) {
  const demo = createDemoServer(async () => {
    const configured = ctx.settings.describe({ redactSecrets: true }).find(row => row.ns === 'llm-deepseek')?.value?.apiKeyEnv
    const ref = typeof configured === 'string' && configured.trim() ? configured : 'DEEPSEEK_API_KEY'
    return (await ctx.credentials.resolve(ref))?.value
  }, fetch, 43187, customProvider(ctx.credentials))
  const service = { launch: () => demo.launch() }
  Object.defineProperty(service, 'typertRemote', {
    value: { service, serviceKey: 'studyChat', namespace: 'studyChat' },
  })
  ctx.provide('studyChat', service)
  ctx.effect(() => () => demo.close())
}
