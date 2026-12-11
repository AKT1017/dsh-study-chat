import { z } from 'zod'

export const packageName = 'dsh-study-chat'
const schema = z.string().url()
export const launchDescriptor = {
  id: packageName + '#studyChat/launch',
  service: 'studyChat',
  namespace: 'studyChat',
  method: 'launch',
  invocation: { kind: 'direct' },
  parameters: [],
  result: { mode: 'strict', typeSymbol: packageName + '#LaunchUrl', schema, create: () => schema },
}
