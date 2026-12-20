// Each cue is independently playable. Keep ordinals (e.g. “3. kaburga”) together.
export function cuesFor(text: string) {
  return text.replace(/(\d)\s*–\s*(\d)/g, '$1 ile $2').replace(/(\d) *g(?!\p{L})/gu, '$1 gram')
    .replace(/(\d) *cm(?!\p{L})/gu, '$1 santimetre').replace(/\s*[→·]\s*/g, ', ')
    .split(/\n+|(?<=[\p{L}”][.?!])(?<!\b[IVX]+\.)\s+/u).map(s => s.trim()).filter(Boolean)
}

export const spokenOptions = (order: number[], label: (v: number) => string) =>
  order.map((v, i) => `${String.fromCharCode(65 + i)} seçeneği: ${label(v)}`).join('\n')

type Word = { at: number; start: number }
type Clip = { id: string; error?: boolean; pcm: Float32Array; sampleRate: number; words: Word[] }
export type Reading = { cue: number; word: number; status: 'loading' | 'speaking' | 'paused' | 'ended' | 'error' }

// Use an installed Turkish voice if available. Never send the lesson, answers
// or any part of the user's session to a remote speech provider.
export function narrator(cues: string[], notify: (reading: Reading) => void) {
  const synth = window.speechSynthesis
  let voice = synth?.getVoices().find(v => v.localService && /^tr(?:[-_]|$)/i.test(v.lang))
  let utterance: SpeechSynthesisUtterance | undefined
  let worker: Worker | undefined, audio: AudioContext | undefined, source: AudioBufferSourceNode | undefined
  let generation = 0, wordTimer = 0, timeout = 0, rate = 1
  let cue = 0, word = -1, status: Reading['status'] = 'loading'
  const clips = new Map<string, Promise<Clip>>()
  function update(next: Reading['status'], position = word) {
    status = next
    word = position
    notify({ cue, word, status })
  }
  function stop() {
    generation++
    clearTimeout(timeout)
    cancelAnimationFrame(wordTimer)
    if (utterance) { utterance = undefined; synth.cancel() }
    if (source) { source.onended = null; source.stop(); source.disconnect(); source = undefined }
  }
  function clip(index: number) {
    const id = `${index}:${rate}`
    const pending = clips.get(id)
    if (pending) return pending
    worker ??= new Worker('/voice/reader.js', { type: 'module' })
    const engine = worker
    const result = new Promise<Clip>((resolve, reject) => {
      const timer = setTimeout(fail, 16000)
      function cleanup() {
        clearTimeout(timer)
        engine.removeEventListener('message', message)
        engine.removeEventListener('error', fail)
      }
      function fail() { cleanup(); clips.delete(id); reject(new Error('Ses yüklenemedi.')) }
      function message(e: MessageEvent<Clip>) {
        if (e.data.id !== id) return
        if (e.data.error || !e.data.pcm.length) { fail(); return }
        cleanup(); resolve(e.data)
      }
      engine.addEventListener('message', message)
      engine.addEventListener('error', fail)
      engine.postMessage({ id, rate, text: cues[index] })
    })
    clips.set(id, result)
    return result
  }
  async function local(id: number, from: number) {
    try {
      const context = audio ??= new AudioContext()
      const [track] = await Promise.all([clip(cue), context.resume()])
      if (id !== generation) return
      clearTimeout(timeout)
      const buffer = context.createBuffer(1, track.pcm.length, track.sampleRate)
      buffer.getChannelData(0).set(track.pcm)
      const player = source = context.createBufferSource()
      player.buffer = buffer
      player.connect(context.destination)
      const words = track.words
      let pos = Math.max(0, words.findIndex(w => w.start >= from))
      const offset = words[pos]?.at ?? 0, start = context.currentTime - offset
      player.onended = () => { if (generation === id) play(cue + 1) }
      player.start(0, offset)
      update('speaking', words[pos]?.start ?? -1)
      function tick() {
        if (generation !== id) return
        while (pos + 1 < words.length && words[pos + 1].at <= context.currentTime - start) pos++
        if (words[pos] && words[pos].start !== word) update('speaking', words[pos].start)
        if (pos + 1 < words.length) wordTimer = requestAnimationFrame(tick)
      }
      tick()
      // Generate only the next phrase ahead of playback, never the entire atlas.
      if (cue + 1 < cues.length) void clip(cue + 1).catch(() => {})
    } catch {
      if (id === generation) failed()
    }
  }
  function failed() {
    stop(); worker?.terminate(); worker = undefined; clips.clear()
    void audio?.close(); audio = undefined
    update('error')
  }
  function play(index: number, from = 0) {
    stop()
    if (index >= cues.length) { update('ended', -1); return }
    cue = Math.max(0, index)
    const id = generation
    update('loading', -1)
    if (!voice) {
      timeout = window.setTimeout(failed, 17000)
      void local(id, from)
      return
    }
    const fallback = () => {
      if (id !== generation) return
      voice = undefined
      play(cue, from)
    }
    try {
      const line = utterance = new SpeechSynthesisUtterance(cues[cue].slice(from))
      line.lang = 'tr-TR'; line.voice = voice; line.rate = rate
      line.onstart = () => {
        if (id !== generation) return
        clearTimeout(timeout); update('speaking')
      }
      line.onboundary = e => {
        if (id === generation && e.name === 'word') update('speaking', from + e.charIndex)
      }
      line.onend = () => { if (id === generation) { utterance = undefined; play(cue + 1) } }
      line.onerror = fallback
      timeout = window.setTimeout(fallback, 2600)
      synth.speak(line)
    } catch { fallback() }
  }
  function pause() {
    if (status === 'speaking' || status === 'loading') { stop(); update('paused') }
  }
  return {
    play, pause,
    toggle() {
      if (status === 'speaking' || status === 'loading') pause()
      else if (status === 'ended') play(0)
      else play(cue, Math.max(0, word))
    },
    speed(value: number) {
      rate = value
      if (status === 'speaking' || status === 'loading') play(cue, Math.max(0, word))
    },
    dispose() { stop(); worker?.terminate(); clips.clear(); void audio?.close() },
  }
}
