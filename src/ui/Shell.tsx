import { useEffect, useRef, useState } from 'preact/hooks'
import type { Raster } from '../codec/pixels.ts'
import { Icon, Mark, Modal, name, num, type Route, rooms, routes } from './common.tsx'
import { Sculpture } from './Sculpture.tsx'

type HeaderProps = {
  index: () => void
  notes: () => void
  motion: boolean
  toggleMotion: () => void
}
export function Header({ index, notes, motion, toggleMotion }: HeaderProps) {
  const [full, setFull] = useState(Boolean(document.fullscreenElement))
  useEffect(() => {
    const update = () => setFull(Boolean(document.fullscreenElement))
    document.addEventListener('fullscreenchange', update)
    return () => document.removeEventListener('fullscreenchange', update)
  }, [])
  function fullscreen() {
    const task = full ? document.exitFullscreen() : document.documentElement.requestFullscreen()
    void task.catch(() => setFull(Boolean(document.fullscreenElement)))
  }
  return (
    <header class="topbar">
      <a class="wordmark" href="#foyer" aria-label={`MLI · ${name} home`}>
        <Mark />
        <span>MLI</span>
      </a>
      <nav class="top-links" aria-label="Museum">
        <button type="button" onClick={index} class="nav-link">
          <Icon id="grid" size={16} />
          Exhibits
        </button>
        <button type="button" onClick={notes} class="nav-link">
          <Icon id="book" size={17} />
          Field notes
        </button>
        <span class="rule" />
        <button
          type="button"
          class="plain-icon motion"
          title={motion ? 'Pause motion' : 'Enable motion'}
          aria-label={motion ? 'Pause motion' : 'Enable motion'}
          onClick={toggleMotion}
        >
          <span class="motion-glyph">
            <Icon id={motion ? 'pause' : 'play'} size={16} />
          </span>
        </button>
        {document.fullscreenEnabled && (
          <button
            type="button"
            class="plain-icon fullscreen"
            title={full ? 'Exit fullscreen' : 'Enter fullscreen'}
            aria-label={full ? 'Exit fullscreen' : 'Enter fullscreen'}
            onClick={fullscreen}
          >
            <Icon id={full ? 'shrink' : 'expand'} size={19} />
          </button>
        )}
      </nav>
    </header>
  )
}

export function Foyer({ source, motion }: { source?: Raster; motion: boolean }) {
  return (
    <main id="main" class="foyer">
      <div class="opening">
        <div class="eyebrow">
          <span class="line" />
          Interactive exhibition · 09 rooms
        </div>
        <h1 tabIndex={-1}>
          The Museum
          <br />{' '}
          <span>
            of <em>Lost</em>
          </span>
          <br /> Information
        </h1>
        <p>When does compression stop preserving reality and start creating it?</p>
        <a class="primary" href="#lossless">
          Begin the tour <Icon id="arrow" size={21} />
        </a>
      </div>
      <div class="feature">
        {source ? (
          <Sculpture image={source} butterfly hero motion={motion} />
        ) : (
          <span role="status" class="loading">
            Preparing the specimen…
          </span>
        )}
      </div>
    </main>
  )
}

export function IndexBar({ route }: { route: Route }) {
  return (
    <nav
      aria-label="Exhibition index"
      class={`index-bar ${route === 'foyer' ? 'foyer-index' : ''}`}
    >
      {rooms.map((item, i) => (
        <a
          key={item.id}
          class="index-link"
          href={`#${item.id}`}
          aria-current={route === item.id ? 'page' : undefined}
        >
          <span class="number">{num(i + 1)}</span>
          <span>{item.name}</span>
          <Icon id="upRight" size={15} />
        </a>
      ))}
    </nav>
  )
}

export function IndexModal({ route, close }: { route: Route; close: () => void }) {
  const chamber = useRef<HTMLAnchorElement>(null)
  return (
    <Modal title="Exhibits" close={close}>
      <p class="lede directory-intro">
        Explore the five foundations or go straight to the four experiments.
      </p>
      <button
        type="button"
        class="text-action directory-jump"
        onClick={() => {
          chamber.current?.focus({ preventScroll: true })
          chamber.current?.scrollIntoView({ block: 'start' })
        }}
      >
        Jump to rooms 06–09 <Icon id="down" size={18} />
      </button>
      <nav aria-label="All exhibits" class="directory">
        {rooms.map((chapter, i) => (
          <a
            key={chapter.id}
            ref={chapter.id === 'chamber' ? chamber : undefined}
            onClick={close}
            href={`#${chapter.id}`}
            aria-current={route === chapter.id ? 'page' : undefined}
          >
            <span class="number">{num(i + 1)}</span>
            <div>
              <h3>{i < 5 ? chapter.name : chapter.title}</h3>
              <p>{chapter.intro}</p>
            </div>
            <Icon id="upRight" size={20} />
          </a>
        ))}
        {route !== 'foyer' && (
          <a href="#foyer">
            <Icon id="back" />
            Back to the entrance
          </a>
        )}
      </nav>
    </Modal>
  )
}

export function TourNav({ route }: { route: Route }) {
  const idx = routes.indexOf(route)
  const next = rooms[idx]
  return (
    <nav class="tour-nav" aria-label="Guided tour">
      <a
        class="round"
        href={`#${routes[idx - 1]}`}
        aria-label={idx === 1 ? 'Back to the entrance' : 'Previous exhibit'}
      >
        <Icon id="back" size={20} />
      </a>
      <a class="primary" href={`#${next ? next.id : 'foyer'}`}>
        {next ? `Next · ${next.name}` : 'Return to entrance'}
        <Icon id="arrow" size={19} />
      </a>
      {route === 'language' && (
        <a class="text-action return-door" href="#foyer">
          Return to entrance
        </a>
      )}
    </nav>
  )
}
