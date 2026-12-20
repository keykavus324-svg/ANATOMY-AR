import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { LoaderCircle, RefreshCw } from 'lucide-react'
import type { Meta, RenderState } from '../lib/geometry'
import type { makeView } from '../lib/renderer'

export type View = Awaited<ReturnType<typeof makeView>>
export function Model({
  state,
  shown,
  view,
  ready,
  fallback,
}: {
  state: RenderState
  shown: boolean
  view: RefObject<View | null>
  ready: (m: Meta) => void
  fallback?: () => void
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  // The opening plate is interactive on its own. Don't fetch the full mesh
  // until a rotation, a layer or an explicit 3D view actually needs it.
  const [requested, request] = useState(shown)
  if (shown && !requested) request(true)
  const [loaded, setLoaded] = useState(false)
  const [issue, setIssue] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const delay = state.single ? 0 : 180
  useEffect(() => {
    if (!requested) return
    const node = canvas.current!
    let closed = false
    const lost = () => { if (!closed) setIssue(true) }
    node.addEventListener('webglcontextlost', lost)
    const start = window.setTimeout(async () => {
      try {
        const { makeView } = await import('../lib/renderer')
        if (closed) return
        const engine = await makeView(node)
        if (closed) {
          engine.dispose()
          return
        }
        view.current = engine
        ready(engine.meta)
        setLoaded(true)
      } catch {
        if (!closed) setIssue(true)
      }
    }, delay)
    return () => {
      closed = true
      node.removeEventListener('webglcontextlost', lost)
      window.clearTimeout(start)
      view.current?.dispose()
      view.current = null
    }
  }, [attempt, view, ready, delay, requested])
  useLayoutEffect(() => {
    if (!loaded || !shown || issue) return
    function render() {
      try { view.current?.draw(state) }
      catch { setIssue(true) }
    }
    if (state.camera) {
      render()
      return
    }
    const id = requestAnimationFrame(render)
    return () => cancelAnimationFrame(id)
  }, [state, shown, loaded, view, issue])
  return (
    <>
      <canvas
        key={attempt}
        aria-label={state.camera ? 'Vücuda sabit 3D anatomi modeli' : 'Döndürülebilir 3D anatomi modeli'}
        ref={canvas}
        className="body-canvas"
        style={{ visibility: shown ? 'visible' : 'hidden' }}
      />
      {shown && (!loaded || issue) && (
        <div className={'model-status' + (issue ? ' sa-warning' : '')} role="status">
          {issue ? (<>
            3D model yüklenemedi.
            <button
              onClick={() => {
                setIssue(false)
                setLoaded(false)
                setAttempt((n) => n + 1)
              }}
            >
              <RefreshCw size={17} />
              3D modeli yeniden yükle
            </button>
            {fallback && <button onClick={fallback}>{state.single ? 'Görselle devam et' : 'Hafif atlasla devam et'}</button>}
          </>) : (
            <>
              <LoaderCircle className="animate-spin" size={18} /> 3D model yükleniyor…
            </>
          )}
        </div>
      )}
    </>
  )
}
