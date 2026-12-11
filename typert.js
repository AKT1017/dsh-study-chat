import { launchDescriptor, packageName } from './protocol.js'

export const TYPERT = {
  package: packageName,
  face: 'host',
  schemas: [],
  model: { services: [], events: [], objects: [] },
  invocations: [launchDescriptor],
}
export default TYPERT
