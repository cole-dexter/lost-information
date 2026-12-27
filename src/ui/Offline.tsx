import { useEffect, useState } from 'preact/hooks'
import { bytes, Icon } from './common.tsx'

const script = '/worker.js'
const prefix = 'lost-info-v1-'
const size = Number(document.querySelector<HTMLMetaElement>('meta[name="museum-bytes"]')?.content)
const supported = import.meta.env.PROD && 'serviceWorker' in navigator && 'caches' in window
function ours(reg: ServiceWorkerRegistration) {
  return [reg.installing, reg.waiting, reg.active].some(
    (worker) => worker?.scriptURL === location.origin + script,
  )
}

function complete(worker: ServiceWorker, repair = false) {
  return new Promise<boolean>((resolve) => {
    const { port1, port2 } = new MessageChannel()
    const timeout = setTimeout(() => finish(false), repair ? 90_000 : 25_000)
    function finish(ok: boolean) {
      clearTimeout(timeout)
      port1.close()
      resolve(ok)
    }
    port1.onmessage = (event) => finish(event.data === true)
    worker.postMessage(repair ? 'museum-repair' : 'museum-check', [port2])
  })
}

async function present() {
  const reg = await navigator.serviceWorker.getRegistration('/')
  return reg?.active && ours(reg) ? complete(reg.active) : false
}

async function install() {
  const previous = await navigator.serviceWorker.getRegistration('/')
  if (previous && !ours(previous)) throw new Error('Another app controls this address.')
  if (previous?.active) {
    if (await complete(previous.active, true)) return
    throw new Error('Unable to restore the offline collection.')
  }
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
  const [busy, setBusy] = useState(supported)
  const [error, setError] = useState(false)
  useEffect(() => {
    if (!supported) return
    void present()
      .then(setSaved)
      .catch(() => setError(true))
      .finally(() => setBusy(false))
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
          : `Save all nine rooms here, including the two small text models, photographs and spoken audio. The collection is ${bytes(size)} before transfer compression. It excludes your photos, text and the large model weights.`}
      </p>
      <p>
        Saved copies check for updates online. Close all museum tabs to let a new edition take over.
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
