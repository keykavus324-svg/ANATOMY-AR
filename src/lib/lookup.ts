import { createElement, type KeyboardEvent, type ReactNode } from 'react'
import { findStructures, normalize, type Structure, type System } from './atlas'
import { findTopics, topics, type Lesson, type Topic } from './academy'

// Only for search suggestions, never for grading. A transposed pair counts as
// one typo. Stop at the first unmatched suffix once the edit budget runs out.
function closePrefix(input: string, word: string, budget: number): number {
  let i = 0
  while (i < input.length && input[i] === word[i]) i++
  if (i === input.length) return 0
  if (i === word.length) return input.length - i
  if (!budget) return Infinity
  const swap = input[i] === word[i + 1] && input[i + 1] === word[i]
  return 1 + Math.min(
    closePrefix(input.slice(i + 1), word.slice(i + 1), budget - 1),
    closePrefix(input.slice(i + 1), word.slice(i), budget - 1),
    closePrefix(input.slice(i), word.slice(i + 1), budget - 1),
    swap ? closePrefix(input.slice(i + 2), word.slice(i + 2), budget - 1) : Infinity,
  )
}

const words = (s: string) => normalize(s).match(/[\p{L}\p{N}]+/gu) ?? []
type Scope = { parts?: Structure[]; systems?: System[]; lessons?: Lesson[] }
type Results = { structures: Structure[]; study: Topic[]; suggested: boolean }

export function lookup(query: string, { parts = [], systems = [], lessons = [] }: Scope): Results {
  const structures = findStructures(parts, query, systems)
  const study = findTopics(lessons, query)
  // Search only the supplied collection, e.g. saved items or this slice. Never
  // replace a real result from either collection with a spelling suggestion.
  const exact = { structures, study, suggested: false }
  if (structures.length || study.length || query.length < 4 || query.length > 70) return exact
  const tokens = words(query)
  if (!tokens.some(t => t.length >= 4) || tokens.length > 7) return exact
  const costs = tokens.map(token => {
    const cache = new Map<string, number>()
    const allowed = token.length < 4 || /\d/.test(token) ? 0 : token.length >= 8 ? 2 : 1
    return (word: string) => {
      const known = cache.get(word)
      if (known !== undefined) return known
      // Digits distinguish anatomical structures such as C1 and C2.
      const delta = Math.abs(word.length - token.length)
      const distance = token === word ? 0 : /\d/.test(word + token) ? Infinity
        : closePrefix(token, word, allowed)
      const cost = distance > allowed ? Infinity : distance * 100 + Math.min(delta, 15)
      cache.set(word, cost)
      return cost
    }
  })
  function rank(label: string) {
    const candidates = words(label)
    let score = Math.abs(candidates.length - tokens.length) * 2
    for (const cost of costs) {
      score += Math.min(...candidates.map(cost))
      if (score >= 300) return Infinity
    }
    return score
  }
  function suggest<T>(items: T[], names: (item: T) => string[]) {
    return items.map(item => ({ item, score: Math.min(...names(item).map(rank)) }))
      .filter(hit => Number.isFinite(hit.score))
      .sort((a, b) => a.score - b.score).slice(0, 6).map(hit => hit.item)
  }
  const models = suggest(parts, p => [p.name, p.latin])
  const lessonsFound = suggest(topics(lessons), ({ lesson, slot }) =>
    slot === -1 ? [lesson.title] : [lesson.terms[slot][2], lesson.terms[slot][3]])
  return { structures: models, study: lessonsFound, suggested: !!(models.length || lessonsFound.length) }
}

// Match on the same folded spelling as lookup, but always display the original
// Turkish and Latin text. Only letter/number tokens enter the expression.
export function resultText(query: string) {
  const q = normalize(query)
  const terms = [...new Set(words(q).filter(t => t.length > 1))].sort((a, b) => b.length - a.length)
  const pattern = terms.length ? new RegExp(terms.join('|'), 'gu') : null
  function mark(text: string) {
    if (!pattern) return text
    const pieces: ReactNode[] = []
    let end = 0
    for (const m of normalize(text).matchAll(pattern)) {
      if (m.index > end) pieces.push(text.slice(end, m.index))
      end = m.index + m[0].length
      pieces.push(createElement('mark', { key: m.index }, text.slice(m.index, end)))
    }
    return end ? [...pieces, text.slice(end)] : text
  }
  // Show why a hit was returned when the match is in an otherwise hidden field.
  function context(visible: string, ...fields: string[]) {
    if (!pattern) return null
    const label = normalize(visible)
    const missing = terms.filter(t => !label.includes(t))
    if (!missing.length) return null
    for (const text of fields) {
      const folded = normalize(text)
      const term = folded.includes(q) ? q : missing.find(t => folded.includes(t))
      if (!term) continue
      const at = folded.indexOf(term)
      const start = at < 22 ? 0 : text.lastIndexOf(' ', at - 12) + 1
      const stop = text.indexOf(' ', at + term.length + 16)
      const snippet = text.slice(start, stop < 0 ? undefined : stop)
      return createElement('span', { className: 'hit-context' }, start ? '…' : '', mark(snippet), stop < 0 ? '' : '…')
    }
    return null
  }
  return { mark, context }
}

export function stepResult(e: KeyboardEvent<HTMLElement>, selector = '.search-field input, .result-main, .ac-hit') {
  if (e.altKey || e.ctrlKey || e.metaKey || e.nativeEvent.isComposing || (e.key !== 'ArrowDown' && e.key !== 'ArrowUp')) return
  const items = [...e.currentTarget.querySelectorAll<HTMLElement>(selector)]
  if (!(items[0] instanceof HTMLInputElement) || items.length < 2) return
  const at = items.findIndex(item => item === e.target)
  if (at < 0) return
  e.preventDefault(); e.stopPropagation()
  const next = items[(at + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]
  next.focus({ preventScroll: true })
  next.scrollIntoView({ block: 'nearest', inline: 'nearest' })
}
