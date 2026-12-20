import { useLayoutEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowLeftRight, Check, Ear, EyeOff, Headphones, MessageCircle, RotateCcw, UsersRound, X } from 'lucide-react'
import { shuffle, teachingPlate, type Lesson } from '../lib/academy'
import { Source } from './ClassActivity'
import { ReadAloud } from './ReadAloud'
import { StudyPlate } from './StudyPlate'
import './family-play.css'

type Round = { cards: number[]; choices: number[]; secret?: number; passed?: boolean; guess?: number; firstCorrect?: boolean }

export default function FamilyPlay({ lesson, pair, plain, back }: { lesson: Lesson; pair: number[]; plain: boolean; back: () => void }) {
  // Shuffle the face-down cards independently of the numbered answer positions.
  const deal = (firstCorrect?: boolean): Round => ({ cards: shuffle(pair), choices: shuffle(pair), firstCorrect })
  const [round, setRound] = useState(() => deal())
  const heading = useRef<HTMLHeadingElement>(null)
  const { cards, choices, secret, passed, guess, firstCorrect } = round
  const turn = firstCorrect === undefined ? 1 : 2, listener = 3 - turn
  const plate = teachingPlate(lesson), terms = choices.map(i => plate.terms[i])
  const target = secret === undefined ? -1 : choices.indexOf(secret), term = terms[target]
  const reveal = guess !== undefined, guessing = passed && !reveal
  const phase = !term ? 'draw' : !passed ? 'tell' : guessing ? 'guess' : 'review'
  const correct = guess === target, score = Number(firstCorrect ?? false) + Number(correct)
  const title = !term ? `${turn}. oyuncu, bir kart seç` : !passed ? 'Adını söylemeden anlat'
    : guessing ? `${listener}. oyuncu, hangi yapı anlatıldı?` : correct ? 'Birlikte buldunuz!' : `Doğru yanıt: ${term[2]}`
  const instruction = !term ? 'Diğer oyuncu ekrana bakmasın. Kartlar her turda yeniden karışır.'
    : !passed ? `Yapının yerini veya görevini kendi sözlerinle tarif et. Sonra kartı gizleyip cihazı ${listener}. oyuncuya ver.`
    : guessing ? (plain ? 'Tarife uyan adı seç.' : 'Şekildeki numaraya veya aşağıdaki ada dokun.')
    : turn === 2 ? `İki turda ${score} doğru. Bu iki yapı arasında bir fark söyleyin.` : 'Şimdi rolleri değiştirin. Bu kez 2. oyuncu anlatsın.'
  const speech = `${title}\n${instruction}\n` + (guessing ? terms.map((t, i) => `${i + 1}. ${t[2]}`).join('\n')
    : term ? `${term[2]}. ${term[3]}. ${term[4]}` : '')
  const audio = <ReadAloud key={phase} label={!term ? 'Kuralları dinle' : !passed ? 'Gizli kartı dinle' : guessing ? 'Seçenekleri dinle' : 'Açıklamayı dinle'} text={speech} />
  const choose = (i: number) => setRound({ ...round, guess: i })
  useLayoutEffect(() => {
    heading.current?.closest('.cc-scroll')?.scrollTo(0, 0)
    heading.current?.focus({ preventScroll: true })
  }, [phase, turn])
  return <div className={'cc-grid fp-game' + (plain ? ' cc-plain' : '')}>
    {!plain && <section className="cc-view" aria-label="Oyun şekli">
      <div className="cl-caption">{lesson.caption}</div>
      <StudyPlate key={phase} lesson={{ ...plate, terms }} compactLabels latin={false}
        mode={!term ? 'plain' : !passed ? 'target' : guessing ? 'numbers' : 'names'}
        selected={guessing ? -1 : target} pick={guessing ? choose : undefined} wrong={guess ?? -1} />
      <Source lesson={lesson} />
    </section>}
    <section className="cc-study">
      <div className="cl-step"><span>{guessing ? <Ear /> : reveal ? <UsersRound /> : <MessageCircle />}{guessing ? 'Tahmin sırası' : reveal ? 'Birlikte kontrol' : 'Anlatma sırası'}</span>
        {phase !== 'tell' && audio}
        <b>Tur {turn} / 2</b></div>
      <h3 ref={heading} tabIndex={-1}>{title}</h3>
      <p>{instruction}</p>
      {!term ? <div className="fp-cards">{cards.map((slot, i) => <button key={i} aria-label={`${i + 1}. gizli kartı aç`} onClick={() => setRound({ ...round, secret: slot })}>
        <span aria-hidden="true">?</span></button>)}</div> : <>
        {passed && <div className="cl-choices">{terms.map((t, i) => <button key={i} disabled={reveal} onClick={() => choose(i)}
          className={reveal && i === target ? 'right' : i === guess ? 'wrong' : ''}><span>{i + 1}</span><b>{t[2]}</b>{reveal && (i === target ? <Check /> : i === guess ? <X /> : null)}</button>)}</div>}
        {!guessing && <article className="cc-card" data-selected="true">
          <strong>{term[2]}</strong><i lang="la">{term[3]}</i><p>{term[4]}</p>
        </article>}
      </>}
      {phase === 'tell' && <>
        <div className="fp-audio"><small><Headphones />Kulaklık önerilir</small>{audio}</div>
        <button className="cl-main" onClick={() => setRound({ ...round, passed: true })}><EyeOff />Kartı gizle ve devret</button>
      </>}
      {reveal && <button className="cl-main" onClick={() => setRound(turn === 1 ? deal(correct) : deal())}>{turn === 1 ? <><ArrowLeftRight />Rolleri değiştir</> : <><RotateCcw />Tekrar oyna</>}</button>}
      <button className="cl-link" onClick={back}><ArrowLeft />Karşılaştırmaya dön</button>
    </section>
  </div>
}
