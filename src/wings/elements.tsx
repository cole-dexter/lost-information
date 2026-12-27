import type { ComponentChildren } from 'preact'
import { useId, useLayoutEffect, useRef, useState } from 'preact/hooks'
import { Alert, Icon, num, routes, type Wing } from '../ui/common.tsx'
import './wing.css'

type Content = { children: ComponentChildren }
export function Heading({
  route,
  tag,
  title,
  children,
}: { route: Wing; tag: string; title: ComponentChildren } & Content) {
  return (
    <div class="room-heading">
      <div class="eyebrow">
        {num(routes.indexOf(route))} / {num(routes.length - 1)}
        <span class="line" />
        {tag}
      </div>
      <h1 tabIndex={-1}>{title}</h1>
      <p>{children}</p>
    </div>
  )
}
export function Section({
  tag,
  title,
  children,
  aside,
  id,
}: { tag: string; title: ComponentChildren; aside?: ComponentChildren; id?: string } & Content) {
  const label = useId()
  return (
    <section class="explore" aria-labelledby={label} id={id}>
      <header class="explore-head">
        <div>
          <span class="eyebrow">{tag}</span>
          <h2 id={label}>{title}</h2>
        </div>
        {aside}
      </header>
      {children}
    </section>
  )
}
export function Fold({
  label,
  children,
  open,
  onToggle,
}: { label: string; open?: boolean; onToggle?: (open: boolean) => void } & Content) {
  return (
    <details
      class="annotation"
      open={open}
      onToggle={onToggle && ((e) => onToggle(e.currentTarget.open))}
    >
      <summary>
        {label}
        <Icon id="down" size={16} />
      </summary>
      <div>{children}</div>
    </details>
  )
}
export function Actions({ children }: Content) {
  return <div class="room-actions">{children}</div>
}

/** Keep visible tables out of the tab order unless they actually need scrolling.
 * Closed details report zero size, so observe the table as well as its viewport. */
export function DataTable({
  children,
  caption,
  distribution,
}: Content & {
  caption: ComponentChildren
  distribution?: boolean
}) {
  const id = useId()
  const frame = useRef<HTMLElement>(null)
  const [overflow, set] = useState(false)
  useLayoutEffect(() => {
    const host = frame.current
    if (!host) return
    function measure() {
      if (host) set(host.scrollWidth > host.clientWidth || host.scrollHeight > host.clientHeight)
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(host)
    if (host.firstElementChild) observer.observe(host.firstElementChild)
    return () => observer.disconnect()
  }, [])
  return (
    <section
      class={distribution ? 'table-frame distribution' : 'table-frame'}
      ref={frame}
      tabIndex={overflow ? 0 : undefined}
      aria-labelledby={id}
    >
      <table>
        <caption class="sr-only" id={id}>
          {caption}
        </caption>
        {children}
      </table>
    </section>
  )
}

export function Select<T extends string | number>({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value: T
  options: readonly (readonly [T, string])[]
  onChange: (v: T) => void
}) {
  return (
    <label class="selector">
      <span>{label}</span>
      <select
        value={String(value)}
        onChange={(e) => {
          const next = options.find(([id]) => String(id) === e.currentTarget.value)
          if (next) onChange(next[0])
        }}
      >
        {options.map(([id, name]) => (
          <option key={id} value={String(id)}>
            {name}
          </option>
        ))}
      </select>
    </label>
  )
}
export function Choices<T extends string | number>({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value: T
  options: readonly (readonly [T, string])[]
  onChange: (v: T) => void
}) {
  return (
    <fieldset class="segments" aria-label={label}>
      {options.map(([id, name]) => (
        <button key={id} type="button" aria-pressed={id === value} onClick={() => onChange(id)}>
          {name}
        </button>
      ))}
    </fieldset>
  )
}
export function Decision({
  label,
  min = 0,
  max,
  value,
  onChange,
  formatted,
  step = 1,
}: {
  label: string
  min?: number
  max: number
  value: number
  formatted: string
  step?: number
  onChange: (value: number) => void
}) {
  return (
    <label class="decision">
      <span class="control-line">
        {label}
        <span class="value">{formatted}</span>
      </span>
      <input
        type="range"
        class="quality"
        min={min}
        max={max}
        step={step}
        value={value}
        aria-label={label}
        aria-valuetext={formatted}
        style={{ '--level': `${(100 * (value - min)) / Math.max(1, max - min)}%` }}
        onInput={(e) => onChange(e.currentTarget.valueAsNumber)}
      />
    </label>
  )
}
export function Waiting({
  label,
  error,
  retry,
}: {
  label: string
  error?: string
  retry?: () => void
}) {
  return error ? (
    <Alert message={error} retry={retry} />
  ) : (
    <div class="waiting" role="status">
      <span />
      {label}
    </div>
  )
}
export function Download({ onClick, children }: { onClick: () => void } & Content) {
  return (
    <button type="button" class="text-action" onClick={onClick}>
      <Icon id="save" size={17} />
      {children}
    </button>
  )
}
export function Facts({ pairs }: { pairs: [string, ComponentChildren][] }) {
  return (
    <dl class="record-values">
      {pairs.map(([k, v]) => (
        <div key={k}>
          <dt>{k}</dt>
          <dd>{v}</dd>
        </div>
      ))}
    </dl>
  )
}
export function Underline({ children, onClick }: { onClick: () => void } & Content) {
  return (
    <button class="underlined" type="button" onClick={onClick}>
      {children}
    </button>
  )
}
