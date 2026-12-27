import { render } from 'preact'
import { useEffect, useRef, useState } from 'preact/hooks'
import type { Raster } from './codec/pixels.ts'
import { REFERENCE, readImage } from './collection.ts'
import { Alert, inWing, name, type Route, rooms, routes } from './ui/common.tsx'
import { ImageExhibit, type LocalPhoto } from './ui/ImageExhibit.tsx'
import { LanguageExhibit } from './ui/LanguageExhibit.tsx'
import { Notes } from './ui/Notes.tsx'
import { Foyer, Header, IndexBar, IndexModal } from './ui/Shell.tsx'
import { Room } from './wings/Room.tsx'
import './style.css'

function routeFromHash(): Route {
  return routes.find((r) => r === window.location.hash.slice(1)) ?? 'foyer'
}

function App() {
  const [route, setRoute] = useState<Route>(routeFromHash)
  const navigated = useRef(false)
  const [modal, setModal] = useState<'index' | 'notes' | null>(null)
  const [motion, setMotion] = useState(
    () => !matchMedia('(prefers-reduced-motion: reduce)').matches,
  )
  const [source, setSource] = useState<Raster>()
  const [local, setLocal] = useState<LocalPhoto>()
  const [failure, setFailure] = useState(false)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    const hash = () => {
      setModal(null)
      navigated.current = true
      setRoute(routeFromHash())
      window.scrollTo(0, 0)
    }
    const media = matchMedia('(prefers-reduced-motion: reduce)')
    const motionChange = () => setMotion(!media.matches)
    window.addEventListener('hashchange', hash)
    media.addEventListener('change', motionChange)
    return () => {
      window.removeEventListener('hashchange', hash)
      media.removeEventListener('change', motionChange)
    }
  }, [])
  useEffect(() => {
    const chapter = rooms.find((c) => c.id === route)
    document.title = chapter ? `${chapter.name} · ${name}` : name
    if (!navigated.current) return
    // A chapter can mount after a local file has been checked. Move focus only on
    // in-app navigation so the skip link remains first on a direct visit.
    const observer = new MutationObserver(focusChapter)
    function focusChapter() {
      const heading = document.querySelector<HTMLElement>('main h1')
      if (!heading && !document.querySelector('[role=alert]')) return
      observer.disconnect()
      navigated.current = false
      if (!document.querySelector('dialog[open]')) heading?.focus({ preventScroll: true })
    }
    observer.observe(document.body, { childList: true, subtree: true })
    focusChapter()
    return () => observer.disconnect()
  }, [route])
  useEffect(() => {
    if (source || route === 'language' || inWing(route)) return
    let live = true
    setFailure(false)
    readImage(REFERENCE)
      .then((r) => {
        if (live) setSource(r)
      })
      .catch(() => {
        if (live) setFailure(true)
      })
    return () => {
      live = false
    }
  }, [attempt, source, route])
  const close = () => setModal(null)
  return (
    <div
      class={`museum ${route === 'foyer' ? 'entrance' : 'exhibit'}`}
      data-motion={motion ? 'on' : 'off'}
    >
      <button
        type="button"
        class="skip"
        onClick={() => document.querySelector<HTMLElement>('main h1')?.focus()}
      >
        Skip to exhibit
      </button>
      <Header
        motion={motion}
        toggleMotion={() => setMotion(!motion)}
        index={() => setModal('index')}
        notes={() => setModal('notes')}
      />
      {inWing(route) ? (
        <Room key={route} route={route} motion={motion && !modal} />
      ) : failure && route !== 'language' ? (
        <Alert
          message="The reference photograph could not be verified."
          retry={() => setAttempt((n) => n + 1)}
        />
      ) : route === 'language' ? (
        <LanguageExhibit />
      ) : route === 'foyer' ? (
        <Foyer source={source} motion={motion && !modal} />
      ) : source ? (
        <ImageExhibit
          key={route}
          mode={route}
          original={source}
          local={local}
          onLocal={setLocal}
          motion={motion && !modal}
        />
      ) : (
        <span role="status" class="loading">
          Opening photograph…
        </span>
      )}
      <IndexBar route={route} />
      {modal === 'index' && <IndexModal route={route} close={close} />}
      {modal === 'notes' && <Notes close={close} />}
    </div>
  )
}
const root = document.getElementById('app')
if (root) render(<App />, root)
