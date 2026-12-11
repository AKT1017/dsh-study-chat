import { startLocalRecording } from '../upstream/src/services/speech/recorder.ts'

export function relayMicrophone(frame, origin) {
  let release = () => {}
  let busy = false
  function receive(event) {
    if (event.source !== frame.contentWindow || event.origin !== origin || event.data !== 'study-chat:start-recording') return
    const port = event.ports[0]
    if (!port) return
    if (busy) {
      port.postMessage({ error: 'InvalidStateError' })
      port.close()
      return
    }
    busy = true
    let recording
    let cancelled = false
    let timer
    release = () => {
      cancelled = true
      clearInterval(timer)
      recording?.cancel()
      port.close()
      busy = false
    }
    port.onmessage = async ({ data }) => {
      if (data === 'cancel') release()
      if (data === 'stop' && recording) {
        const blob = await recording.stop()
        if (!cancelled) port.postMessage({ blob })
        release()
      }
    }
    startLocalRecording(() => port.postMessage({ limit: true })).then(active => {
      if (cancelled) { active.cancel(); return }
      recording = active
      const { analyser } = active
      const bins = new Float32Array(analyser.frequencyBinCount)
      port.postMessage({ started: true, sampleRate: analyser.context.sampleRate, fftSize: analyser.fftSize })
      timer = setInterval(() => {
        analyser.getFloatFrequencyData(bins)
        port.postMessage({ bins })
      }, 50)
    }).catch(error => {
      if (cancelled) return
      port.postMessage({ error: error.name || 'NotAllowedError' })
      release()
    })
  }
  window.addEventListener('message', receive)
  return () => {
    window.removeEventListener('message', receive)
    release()
  }
}
