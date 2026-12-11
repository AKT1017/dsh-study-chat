import { startLocalRecording, type Recording } from './recorder.js'

export async function startRecording(onLimit: () => void): Promise<Recording> {
  if (window.parent === window) return startLocalRecording(onLimit)
  return new Promise((resolve, reject) => {
    const { port1, port2 } = new MessageChannel()
    let latest: Float32Array<ArrayBuffer> = new Float32Array()
    let settled = false
    let finish: ((blob: Blob | null) => void) | undefined
    const timeout = setTimeout(() => {
      port1.postMessage('cancel')
      port1.close()
      reject(new DOMException('Harness microphone did not respond.', 'NotAllowedError'))
    }, 30_000)
    port1.onmessage = ({ data }) => {
      if (data.error && !settled) {
        clearTimeout(timeout)
        port1.close()
        reject(new DOMException('Harness microphone is unavailable.', data.error))
      }
      if (data.started && !settled) {
        settled = true
        clearTimeout(timeout)
        latest = new Float32Array(data.fftSize / 2).fill(-Infinity)
        resolve({
          analyser: {
            fftSize: data.fftSize,
            frequencyBinCount: latest.length,
            context: { sampleRate: data.sampleRate },
            getFloatFrequencyData: target => target.set(latest),
          },
          stop: () => new Promise(done => {
            finish = done
            port1.postMessage('stop')
          }),
          cancel: () => { port1.postMessage('cancel'); port1.close(); finish?.(null) },
        })
      }
      if (data.bins instanceof Float32Array) latest = data.bins
      if (data.limit) onLimit()
      if (Object.hasOwn(data, 'blob')) {
        finish?.(data.blob)
        port1.close()
      }
    }
    window.parent.postMessage('study-chat:start-recording', '*', [port2])
  })
}
