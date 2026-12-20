import { useEffect, useRef, useState } from 'react'
import {
  ArrowLeft, ArrowRight, BookOpen, Check, ChevronRight, CircleCheck, CircleX, GalleryVerticalEnd,
  Lightbulb, ListChecks, MapPin, PencilLine, RotateCcw, ScanEye, Shuffle, Stethoscope, Trophy,
} from 'lucide-react'
import type { AcademyData, Format, Lesson, Topic } from '../lib/academy'
import { checkTerm, countItems, plateUrl, refKey, topics } from '../lib/academy'
import { StudyPlate } from './StudyPlate'

type Question = Topic & { kind: Exclude<Format, 'mixed'>; choices: string[]; key: string; prompt: string; explanation: string }
export type SetUp = { pool: Topic[]; mode: Format; latin: boolean; limit?: number; guided?: boolean }
export type Begin = (setup: SetUp) => void
function mix<T>(items: T[]) {
  const copy = [...items]
  for (let n = copy.length - 1; n > 0; n--) {
    const j = Math.floor(Math.random() * (n + 1))
    ;[copy[n], copy[j]] = [copy[j], copy[n]]
  }
  return copy
}
function generate({ pool, mode, latin, limit, guided }: SetUp): Question[] {
  const all = guided ? pool : mix(pool).slice(0, limit || pool.length)
  let termIndex = 0
  return all.map(({ lesson, slot }, i): Question => {
    const term = lesson.terms[slot]
    if (!term) {
      const [prompt, key, a, b, c, explanation] = lesson.clinical
      return { lesson, slot, kind: 'case', prompt, choices: mix([key, a, b, c]), key, explanation }
    }
    const kind = guided ? (['find', 'identify', 'recall', 'write'] as const)[termIndex++ % 4]
      : mode === 'mixed' ? (i % 3 === 0 ? 'find' : i % 3 === 1 ? 'identify' : 'recall') : mode
    const key = term[latin ? 3 : 2]
    if (kind === 'write') return { lesson, slot, kind, key, choices: [], explanation: term[4],
      prompt: `İşaretli yapının ${latin ? 'Latince' : 'Türkçe'} adını yaz.` }
    const others = mix(lesson.terms.filter(t => t !== term)).slice(0, 3).map(t => t[latin ? 3 : 2])
    const prompt = kind === 'find' ? key : kind === 'identify' ? 'Hangi yapı işaretli?' : kind === 'recall' ? 'Bu tanım hangi yapıya ait?' : 'İşaretli yapının adı ve görevi nedir?'
    return { lesson, slot, kind, choices: mix([key, ...others]), prompt, key, explanation: term[4] }
  })
}

export function Practice({ data, begin, initialLatin, active, clinical }: {
  data: AcademyData; begin: Begin; initialLatin: boolean; active: Lesson; clinical: boolean
}) {
  const [unit, setUnit] = useState('')
  const [lessonId, setLessonId] = useState(0)
  const [latin, setLatin] = useState(initialLatin)
  const [mode, setMode] = useState<Format>(clinical ? 'case' : 'mixed')
  const [limit, setLimit] = useState(10)
  const within = data.lessons.filter(l => !unit || l.unit === unit)
  const pool = within.filter(l => !lessonId || l.id === lessonId)
  const entries = mode === 'case' ? pool.map(lesson => ({ lesson, slot: -1 })) : topics(pool, mode === 'mixed')
  function option(m: Format, title: string, sub: string, Icon: typeof Shuffle) {
    return <button className="ac-mode" type="button" aria-pressed={mode === m} onClick={() => setMode(m)}>
      <Icon /><div><b>{title}</b><span>{sub}</span></div><i>{mode === m && <Check size={14} />}</i>
    </button>
  }
  return <div className="ac-scroll scroll-area">
    <div className="ac-page">
      <div className="ac-super">{clinical ? <Stethoscope /> : <ListChecks />}{clinical ? 'Uygulamalı anatomi' : 'Aktif hatırlama'}</div>
      <h1>{clinical ? 'Klinik vakalar' : 'Soru bankası'}</h1>
      <p className="ac-sub">{clinical ? 'Bulguları anatomik ilişkilerle açıkla. Bir örnek seç veya karışık vaka testi çöz.' : 'Bölüm ve çalışma biçimini seç. Her yanıtın ardından doğru yapıyı ve açıklamasını incele.'}</p>
      <div className="ac-setup">
        <div>
          {!clinical && <div className="ac-modes">
            {option('mixed', 'Karma test', 'Konum, terim, işlev ve vaka', Shuffle)}
            {option('find', 'Yerini bul', 'Şekilde doğru noktayı seç', MapPin)}
            {option('identify', 'Yapıyı tanı', 'Doğru adı seçeneklerden bul', ScanEye)}
            {option('write', 'Adını yaz', 'İşaretli yapıyı seçenek olmadan adlandır', PencilLine)}
            {option('recall', 'Tanımdan bul', 'İpuçlarını birleştir', ListChecks)}
            {option('card', 'Bilgi kartları', 'Hatırla, çevir, değerlendir', GalleryVerticalEnd)}
          </div>}
          {clinical && <div className="ac-cases">
            <h2>{pool.length} vaka</h2>
            {pool.map(l => {
              const status = data.progress.get(refKey(l, -1))
              return <button className="ac-case" key={l.id} onClick={() => begin({ pool: [{ lesson: l, slot: -1 }], mode: 'case', latin: false })}>
                <img src={plateUrl(l, true)} alt="" loading="lazy" />
                <div><span>{l.unit} · Vaka {l.id}</span><p>{l.clinical[0]}</p></div>
                {status ? status.streak ? <CircleCheck className="text-teal-600" /> : <CircleX className="text-rose-500" /> : <ChevronRight />}
              </button>
            })}
          </div>}
        </div>
        <section className="ac-config">
          <div className="ac-between"><h2>Çalışma planı</h2>{!clinical && <button className="ac-link" onClick={() => { setUnit(active.unit); setLessonId(active.id) }}>Açık dersi seç</button>}</div>
          <label>Bölüm<select value={unit} onChange={e => { setUnit(e.target.value); setLessonId(0) }}>
            <option value="">Tüm bölümler</option>
            {data.units.map(u => <option key={u}>{u}</option>)}
          </select></label>
          <label>Ders<select value={lessonId} onChange={e => setLessonId(+e.target.value)}>
            <option value={0}>Tüm dersler ({within.length})</option>
            {within.map(l => <option key={l.id} value={l.id}>{l.title}</option>)}
          </select></label>
          {!clinical && <div className="ac-between ac-language">Terim dili<div className="ac-segment">
            <button aria-pressed={!latin} onClick={() => setLatin(false)}>Türkçe</button>
            <button aria-pressed={latin} onClick={() => setLatin(true)}>Latince</button>
          </div></div>}
          <div className="ac-between ac-limit">{mode === 'card' ? 'Kart' : 'Soru'} sayısı<div className="ac-segment">
            {[5, 10, 20, 0].map(n => <button key={n} aria-pressed={n === (limit >= entries.length ? 0 : limit)}
              disabled={!!n && n >= entries.length} onClick={() => setLimit(n)}>{n || 'Tümü'}</button>)}
          </div></div>
          <button className="primary w-full" onClick={() => begin({ pool: entries, mode, latin, limit })}>
            {mode === 'card' ? 'Kartları aç' : 'Teste başla'} ({Math.min(limit || entries.length, entries.length)}) <ArrowRight />
          </button>
          <p>{clinical ? 'Eğitim için hazırlanmış örneklerdir. Tanı ve tedavi amacı taşımaz.' : mode === 'write'
            ? `${countItems(pool)} terimden ${latin ? 'Latince' : 'Türkçe'} yazma alıştırması. Takılırsan kelimelerin ilk harflerini görebilirsin.`
            : `${countItems(pool)} terim ve ${pool.length} vaka içinden seçtiğin biçime uygun sorular hazırlanır.`}</p>
        </section>
      </div>
    </div>
  </div>
}

function WrittenAnswer({ question, lessons, latin, answer }: {
  question: Question; lessons: Lesson[]; latin: boolean; answer: (ok: boolean, text: string, marker: number) => void
}) {
  const input = useRef<HTMLInputElement>(null)
  const [hint, setHint] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    if (matchMedia('(pointer: fine)').matches) input.current?.focus({ preventScroll: true })
  }, [])
  return <form className="ac-write" onSubmit={e => {
    e.preventDefault()
    const text = input.current!.value.trim()
    const result = checkTerm(lessons, question, latin, text)
    if (result.marker === undefined) {
      setError(result.error)
      input.current?.select()
      return
    }
    answer(result.marker === question.slot, text, result.marker)
  }}>
    <div className="ac-between">
      <label htmlFor="ac-written-name">Yanıtın</label>
      <button className="ac-link" type="button" aria-expanded={hint} onClick={() => setHint(!hint)}>
        <Lightbulb /> {hint ? 'İpucunu gizle' : 'İpucu'}
      </button>
    </div>
    {hint && <div className="ac-initials" role="status" aria-label="İlk harfler">
      {question.key.replace(/^[IVX]+ · /, '').split(/[ -]/).map((word, n) =>
        <span key={n}>{word[0]}{'·'.repeat(word.length - 1)}</span>)}
    </div>}
    <input ref={input} id="ac-written-name" type="text" autoComplete="off" autoCorrect="off" autoCapitalize="off"
      spellCheck={false} enterKeyHint="done" maxLength={100} lang={latin ? 'la' : 'tr'} placeholder={latin ? 'Latince terim' : 'Türkçe terim'}
      aria-invalid={!!error} aria-describedby="ac-spelling" onChange={() => setError('')} />
    <small id="ac-spelling" role="status">{error || 'Büyük harf ve Türkçe karakter farkları dikkate alınmaz.'}</small>
    <button className="primary w-full" type="submit"><Check /> Yanıtı kontrol et</button>
  </form>
}

export function StudyQuiz({ setup, lessons, back, study, grade }: {
  setup: SetUp; lessons: Lesson[]; back: () => void; study: (t: Topic) => void; grade: AcademyData['grade']
}) {
  const [round, setRound] = useState(() => generate(setup))
  const [answers, setAnswers] = useState<{ right: boolean; text: string; marker: number }[]>([])
  const [i, setI] = useState(0)
  const [turned, setTurned] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const response = useRef<HTMLDivElement>(null)
  const q = round[i], result = answers[i], total = round.length
  const term = q?.lesson.terms[q.slot]
  const isCard = q?.kind === 'card', find = q?.kind === 'find', writing = q?.kind === 'write'
  const shown = Boolean(result || turned)
  const mode = shown ? 'names' : find ? 'numbers' : isCard || writing || q?.kind === 'identify' ? 'target' : 'plain'
  useEffect(() => {
    box.current?.scrollTo(0, 0)
    response.current?.scrollTo(0, 0)
  }, [round, i])
  function answer(right: boolean, text = '', marker = -1) {
    if (result) return
    grade(q, right)
    setAnswers([...answers, { right, text, marker }])
    response.current?.scrollTo(0, 0)
  }
  function next() { setI(n => n + 1); setTurned(false) }
  function restart(pool: Topic[]) {
    setRound(generate({ ...setup, pool, limit: pool === setup.pool ? setup.limit : 0 }))
    setI(0); setAnswers([]); setTurned(false)
  }
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (!q || e.metaKey || e.ctrlKey || e.altKey || e.repeat || document.querySelector('.ac-expanded')) return
      if (!shown && !find && !isCard && !writing && /^[a-d]$/i.test(e.key)) {
        const choice = q.choices[e.key.toUpperCase().charCodeAt(0) - 65]
        if (choice) { e.preventDefault(); answer(choice === q.key, choice) }
      }
      if (e.key === 'ArrowRight' && result) { e.preventDefault(); next() }
    }
    document.addEventListener('keydown', key)
    return () => document.removeEventListener('keydown', key)
  })
  if (!q) {
    const errors = round.filter((_, n) => !answers[n].right)
    return <div className="ac-scroll scroll-area"><div className="ac-results">
      <Trophy className="ac-trophy" /><h1>{total - errors.length} / {total} {setup.mode === 'card' ? 'hatırlandı' : 'doğru'}</h1>
      <p className="ac-sub">{errors.length ? 'Zorlandığın başlıklar tekrar listende. Açıklamayı görmek için bir satır seç.' : 'Bu tur tamamlandı. Kalıcı öğrenme için tekrar zamanı gelen başlıkları İlerlemem sayfasında bulabilirsin.'}</p>
      <div className="ac-session-actions">
        <button className="primary" onClick={() => restart(errors.length ? errors : setup.pool)}><RotateCcw />{errors.length ? `Tekrar çalış (${errors.length})` : setup.guided ? 'Turu tekrarla' : 'Yeni tur'}</button>
        <button className="ac-secondary" onClick={back}>{setup.guided ? 'Rotama dön' : 'Bitir'}</button>
      </div>
      {round.map((item, n) => <button className="ac-result" key={n} onClick={() => study(item)}>
        {answers[n].right ? <CircleCheck className="text-teal-600" /> : <CircleX className="text-rose-500" />}
        <div><strong>{item.key}</strong><small>{item.lesson.title} · {item.kind === 'case' ? 'Klinik vaka' : item.lesson.terms[item.slot][setup.latin ? 2 : 3]}</small></div><ChevronRight />
      </button>)}
    </div></div>
  }
  return <div className="ac-session" ref={box}>
    <div className="ac-session-top">
      <button className="ac-link" onClick={back}><ArrowLeft /> Geri dön</button>
      <div><b>{isCard ? 'Kart' : q.kind === 'case' ? 'Vaka' : 'Soru'} {i + 1} / {total}</b><progress value={answers.length} max={total} /></div>
      <span><CircleCheck size={17} />{answers.filter(a => a.right).length} doğru</span>
    </div>
    <div className="ac-test-body scroll-area">
      <div className="ac-test-figure">
        <StudyPlate key={i} lesson={q.lesson} latin={setup.latin} mode={mode} selected={mode === 'numbers' ? -1 : q.slot} wrong={result?.marker ?? -1}
          pick={find && !shown ? slot => answer(slot === q.slot, q.lesson.terms[slot][setup.latin ? 3 : 2], slot) : undefined} />
      </div>
      <div className="ac-problem scroll-area" ref={response}>
        <div className="ac-super">{q.kind === 'case' ? <Stethoscope /> : <BookOpen />}{q.lesson.unit}</div>
        {!shown && <>
          <h2 className={q.kind === 'case' ? 'ac-stem' : ''}>{q.prompt}</h2>
          {find ? <><p>Şekilde bu yapıyı gösteren numaraya dokun.</p>
            <div className="ac-numbers">{q.lesson.terms.map((a, n) => <button key={n} onClick={() => answer(n === q.slot, a[setup.latin ? 3 : 2], n)}>{n + 1}</button>)}</div></>
            : writing ? <WrittenAnswer question={q} lessons={lessons} latin={setup.latin} answer={answer} />
            : isCard ? <button className="primary mt-5" onClick={() => setTurned(true)}><RotateCcw /> Kartı çevir</button>
            : <>
              {q.kind === 'recall' && <p className="ac-recall">{q.explanation}</p>}
              <div className="ac-answers">{q.choices.map((choice, n) => <button key={choice} className="quiz-choice" onClick={() => answer(choice === q.key, choice)}>
                <span>{String.fromCharCode(65 + n)}</span><b>{choice}</b>
              </button>)}</div>
            </>}
          {!isCard && <button className="ac-skip" onClick={() => answer(false)}>Bilmiyorum, açıklamayı gör</button>}
        </>}
        {shown && <div className="ac-feedback" aria-live="polite">
          {result && <div className={result.right ? 'pass' : 'miss'}>{result.right ? <CircleCheck /> : <CircleX />}
            {result.right ? isCard ? 'Hatırladın' : 'Doğru yanıt' : 'Tekrar listene eklendi'}</div>}
          {result && !result.right && result.text && <p className="ac-your">Yanıtın: {result.text}</p>}
          <h2>{q.key}</h2>
          {term && <em>{term[setup.latin ? 2 : 3]}</em>}
          <p>{q.explanation}</p>
          {q.kind === 'case' && <details><summary>Vakayı tekrar oku</summary><p>{q.prompt}</p></details>}
          {isCard && !result ? <div className="ac-session-actions">
            <button className="ac-secondary" onClick={() => answer(false)}>Tekrar gerekli</button>
            <button className="primary" onClick={() => answer(true)}><Check />Hatırladım</button>
          </div> : <button className="primary w-full mt-6" onClick={next}>{i === total - 1 ? 'Sonuçları gör' : isCard ? 'Sonraki kart' : 'Sonraki soru'} <ArrowRight /></button>}
        </div>}
      </div>
    </div>
  </div>
}
