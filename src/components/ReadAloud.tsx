import { useCallback, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { AudioLines, ChevronDown, LoaderCircle, Maximize2, Minimize2, Pause, Play, RotateCcw, SkipBack, SkipForward, Volume2, X } from 'lucide-react'
import { cuesFor, narrator, type Reading } from '../lib/narration'
import type { Structure } from '../lib/atlas'
import './read-aloud.css'

export function StructureAudio({ part, simple, full }: { part: Structure; simple: boolean; full?: boolean }) {
  const text = `${part.name}\n${simple ? part.summary : part.detail}\nKonum: ${part.location}.\n${part.fact}: ${part.value}.`
  return <ReadAloud label="Yapıyı dinle" text={full ? `${text}\n${simple ? part.detail : part.summary}\n${part.note}` : text} />
}

export function ReadAloud({ label, text }: { label: string; text: string }) {
  const [open, setOpen] = useState(false)
  const anchor = useRef<HTMLButtonElement>(null)
  const close = useCallback(() => setOpen(false), [])
  return <>
    <button type="button" className="voice-trigger" ref={anchor} title={label} aria-label={label}
      aria-expanded={open} aria-haspopup="dialog" onClick={() => setOpen(!open)}>
      {open ? <AudioLines /> : <Volume2 />}<span>Dinle</span>
    </button>
    {open && <Player key={text} text={text} anchor={anchor} close={close} />}
  </>
}

function Player({ text, anchor, close }: { text: string; anchor: RefObject<HTMLButtonElement | null>; close: () => void }) {
  const cues = useMemo(() => cuesFor(text), [text])
  const panel = useRef<HTMLDivElement>(null), reader = useRef<ReturnType<typeof narrator> | null>(null)
  const [{ cue, word, status }, report] = useState<Reading>({ cue: 0, word: -1, status: 'loading' })
  const [compact, setCompact] = useState(false)
  const active = status === 'speaking' || status === 'loading'
  const ended = status === 'ended', failed = status === 'error'
  const mini = compact && !failed
  const layout = mini ? 'Metni göster' : 'Oynatıcıyı küçült'
  const action = active ? 'Duraklat' : failed ? 'Yeniden dene' : ended ? 'Baştan dinle' : 'Devam et'
  const phrase = cues[cue]
  const start = word < 0 ? 0 : phrase.slice(0, word).replace(/\S*$/, '').length
  const current = word < 0 ? '' : phrase.slice(start).match(/^\S+/)?.[0] ?? ''

  useLayoutEffect(() => {
    const box = panel.current!, trigger = anchor.current!
    box.showPopover?.()
    const audio = narrator(cues, report)
    reader.current = audio
    audio.play(0)
    function place() {
      const r = trigger.getBoundingClientRect(), height = box.offsetHeight
      if (!r.width || r.bottom < 0 || r.top > innerHeight) { close(); return }
      // Keep the small transport above classroom questions, away from the answers.
      const below = box.classList.contains('voice-mini') ? r.top < height + 20 : r.top < innerHeight - r.bottom
      const space = innerWidth - box.offsetWidth
      box.style.left = `${space < 100 ? space / 2 : Math.max(10, Math.min(space - 10, r.right + 34 - box.offsetWidth))}px`
      box.style.top = `${Math.max(10, Math.min(innerHeight - height - 10, below ? r.bottom + 9 : r.top - height - 9))}px`
    }
    function outside(e: Event) {
      if (!box.contains(e.target as Node) && !trigger.contains(e.target as Node)) close()
    }
    function key(e: KeyboardEvent) {
      if (e.key !== 'Escape') return
      e.stopImmediatePropagation(); e.preventDefault(); close(); trigger.focus({ preventScroll: true })
    }
    function hide() { if (document.hidden) audio.pause() }
    const size = new ResizeObserver(place)
    size.observe(box); size.observe(trigger); place()
    box.querySelector<HTMLButtonElement>('.voice-play')?.focus({ preventScroll: true })
    window.addEventListener('keydown', key, true)
    window.addEventListener('resize', place)
    document.addEventListener('scroll', place, true)
    document.addEventListener('pointerdown', outside, true)
    document.addEventListener('focusin', outside, true)
    document.addEventListener('visibilitychange', hide)
    return () => {
      audio.dispose(); size.disconnect()
      window.removeEventListener('keydown', key, true)
      window.removeEventListener('resize', place)
      document.removeEventListener('scroll', place, true)
      document.removeEventListener('pointerdown', outside, true)
      document.removeEventListener('focusin', outside, true)
      document.removeEventListener('visibilitychange', hide)
    }
  }, [anchor, cues, close])

  return <div className={'voice-panel' + (mini ? ' voice-mini' : '')} role="dialog" aria-label="Sesli anlatım" aria-live="off" popover="manual" ref={panel}
    onKeyDown={e => e.stopPropagation()}>
    <div className="voice-header"><AudioLines /><b>Sesli anlatım</b><small>{cue + 1} / {cues.length}</small>
      {!failed && <button aria-label={layout} title={layout} onClick={() => setCompact(!compact)}>{mini ? <Maximize2 /> : <Minimize2 />}</button>}
      <button aria-label="Anlatımı kapat" onClick={() => { close(); anchor.current?.focus({ preventScroll: true }) }}><X /></button>
    </div>
    <div className="voice-text" lang="tr">{phrase.slice(0, start)}{current && <mark>{current}</mark>}{phrase.slice(start + current.length)}</div>
    {failed && <div className="voice-failure" role="alert">Ses yüklenemedi. Bağlantını kontrol edip yeniden dene.</div>}
    <div className="voice-controls">
      <button aria-label="Önceki cümle" title="Önceki cümle" disabled={!cue} onClick={() => reader.current?.play(cue - 1)}><SkipBack /></button>
      <button className="voice-play" aria-label={action} title={action} onClick={() => reader.current?.toggle()}>
        {status === 'loading' ? <LoaderCircle className="animate-spin" /> : active ? <Pause /> : ended || failed ? <RotateCcw /> : <Play />}
      </button>
      <button aria-label="Sonraki cümle" title="Sonraki cümle" disabled={cue === cues.length - 1} onClick={() => reader.current?.play(cue + 1)}><SkipForward /></button>
      <label title="Okuma hızı"><select aria-label="Okuma hızı" defaultValue="1" onChange={e => reader.current?.speed(Number(e.target.value))}>
        <option value="0.75">0,75×</option><option value="1">1×</option><option value="1.25">1,25×</option><option value="1.5">1,5×</option>
      </select><ChevronDown /></label>
    </div>
  </div>
}
