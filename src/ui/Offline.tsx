import { useEffect, useState } from 'preact/hooks'
import { Icon } from './common.tsx'

const script = '/worker.js'
const prefix = 'lost-info-v1-'
const supported = import.meta.env.PROD && 'serviceWorker' in navigator && 'caches' in window
function ours(reg: ServiceWorkerRegistration) {
  return [reg.installing, reg.waiting, reg.active].some(
    (worker) => worker?.scriptURL === location.origin + script,
  )
}

async function present() {
  const reg = await navigator.serviceWorker.getRegistration('/')
  return Boolean(
    reg && ours(reg) && reg.active && (await caches.keys()).some((key) => key.startsWith(prefix)),
  )
}

async function install() {
  const previous = await navigator.serviceWorker.getRegistration('/')
  if (previous && !ours(previous)) throw new Error('Another app controls this address.')
  const reg = await navigator.serviceWorker.register(script, { scope: '/', updateViaCache: 'none' })
  const worker = reg.installing ?? reg.waiting ?? reg.active
  if (!worker) throw new Error('Service worker unavailable.')
  await new Promise<void>((resolve, reject) => {
    const timeout = setTimeout(() => {
      finish()
      reject(new Error('Timeout'))
    }, 90_000)
    function finish() {
      clearTimeout(timeout)
      worker?.removeEventListener('statechange', check)
    }
    function check() {
      if (worker?.state === 'activated') {
        finish()
        resolve()
      }
      if (worker?.state === 'redundant') {
        finish()
        reject(new Error('The offline install failed.'))
      }
    }
    worker.addEventListener('statechange', check)
    check()
  })
}

async function remove() {
  const reg = await navigator.serviceWorker.getRegistration('/')
  if (reg && ours(reg)) await reg.unregister()
  for (const name of await caches.keys()) if (name.startsWith(prefix)) await caches.delete(name)
}

export function Offline() {
  const [saved, setSaved] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(false)
  useEffect(() => {
    if (!supported) return
    void present()
      .then(setSaved)
      .catch(() => setError(true))
  }, [])
  if (!supported)
    return (
      <p>
        Saving requires the production build in a browser with service workers on HTTPS or
        localhost.
      </p>
    )
  async function toggle() {
    setBusy(true)
    setError(false)
    try {
      if (saved) await remove()
      else await install()
      setSaved(await present())
    } catch {
      setError(true)
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <p>
        {saved
          ? 'Saved on this device. Reopen this address without a connection.'
          : 'Save this exhibition and all five experiments in this browser. Your photos and text are never included.'}
      </p>
      <button type="button" class="text-action" disabled={busy} onClick={toggle}>
        <Icon id={saved ? 'cross' : 'offline'} />
        {busy ? 'Updating…' : saved ? 'Remove offline copy' : 'Save offline'}
      </button>
      {error && (
        <p role="alert">
          Could not update the offline copy. Check the connection and available browser storage.
        </p>
      )}
    </>
  )
}
