// Standalone eSpeak NG Turkish speech worker. GPL-3.0. See NOTICE.txt.
import createEngine from './espeak-ng.js'

async function load() {
  const response = await fetch(new URL('espeak-ng.data', import.meta.url))
  if (!response.ok) throw new Error('Voice data unavailable')
  const bytes = await response.arrayBuffer()
  const module = await createEngine({ getPreloadedPackage: () => bytes })
  const voice = new module.eSpeakNGWorker()
  voice.set_voice('tr')
  return voice
}

let engine
self.onmessage = async ({ data: { id, text, rate } }) => {
  try {
    const voice = await (engine ??= load())
    voice.set_rate(Math.round(164 * rate))
    const chunks = [], words = []
    let length = 0
    voice.synthesize(text, (samples, events) => {
      chunks.push(samples)
      length += samples.length
      for (const e of events) if (e.type === 'word') words.push({ at: e.audio_position / 1000, start: e.text_position - 1 })
    })
    const pcm = new Float32Array(length)
    let i = 0
    for (const chunk of chunks) for (const sample of chunk) pcm[i++] = sample / 32768
    self.postMessage({ id, words, sampleRate: voice.get_samplerate(), pcm }, [pcm.buffer])
  } catch {
    engine = null
    self.postMessage({ id, error: true })
  }
}
