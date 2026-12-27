// Observe the current Space's existing event stream. A local pageSaved or a
// worker sync cycle alone does not acknowledge a particular revision.
export function watchRevision(client, signal, refresh) {
  const path = client.currentPath()
  if (client.psSafetySpace !== client.space || !client.psChangedPaths) {
    client.psSafetySpace = client.space
    client.psChangedPaths = new Set()
    client.psOfflineErrors = new Map()
  }
  const changed = client.psChangedPaths, failures = client.psOfflineErrors
  let stream, hash, checked, confirmed, problem, generation = 0
  // The worker's offline flag can lag behind a newly opened event stream.
  // Revoke the old proof once, without dropping a fresh same-page revision.
  let serverDown = false
  const active = () => !signal.aborted && client.currentPath() === path
  function invalidate() {
    generation++
    hash = checked = confirmed = undefined
  }
  function receive(event) {
    if (!active() || event.currentTarget !== stream || stream !== client.realtimeEvents?.source) return
    let data
    try { data = JSON.parse(event.data) } catch { return } // core reports invalid events
    if (!data || typeof data !== "object") return
    if (data.name !== path && data.action !== 'resync') return
    invalidate()
    serverDown = client.ui?.viewState?.isOnline === false
    const rev = data.revision
    hash = data.action === 'change' && rev?.algorithm === 'sha256' ? rev.hash : undefined
    refresh()
  }
  function lost(event) {
    if (!active() || event.currentTarget !== stream) return
    invalidate()
    refresh()
  }
  function detach() {
    stream?.removeEventListener('message', receive)
    stream?.removeEventListener('error', lost)
  }
  function connect() {
    const next = client.realtimeEvents?.source
    if (next === stream) return
    invalidate()
    detach()
    stream = next
    stream?.addEventListener('message', receive)
    stream?.addEventListener('error', lost)
  }
  function worker(event) {
    if (!active() || !event.source || event.source !== navigator.serviceWorker?.controller) return
    const data = event.data
    if (data?.type === 'online-status') {
      refresh()
      return
    }
    if (typeof data?.path === 'string' && (data.type === 'sync-error' || data.type === 'sync-conflict')) {
      if (data.type === 'sync-conflict') failures.set(data.path,'conflict')
      else if (!failures.has(data.path)) failures.set(data.path,'failed')
    }
    if (data?.path !== path) return
    if (data.type === 'sync-conflict' || data.type === 'sync-error') {
      invalidate()
      problem = data.type === 'sync-conflict' ? 'conflict' : 'error'
      refresh()
    }
  }
  async function verify(text, revision, ticket) {
    try {
      const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
      if (!active() || ticket !== generation || client.contentManager.lastKnownDiskText !== text) return
      if (Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2,'0')).join('') === revision) {
        changed.delete(path)
        if (failures.get(path) !== 'conflict') failures.delete(path)
        confirmed = text
        problem = undefined
        refresh()
      }
    } catch {
      if (active() && ticket === generation) {
        problem = 'unknown'
        refresh()
      }
    }
  }
  connect()
  navigator.serviceWorker?.addEventListener('message', worker, {signal})
  signal.addEventListener('abort', detach, {once:true})
  return kind => {
    if (!active()) return 'local'
    if (kind === 'modified') changed.add(path)
    connect()
    // Reconnecting does not establish which changes occurred in the gap.
    const unavailable = client.ui?.viewState?.isOnline === false
    const offline = navigator.onLine === false || unavailable
    // A dropped stream can outlive a successful acknowledgement, even if
    // navigator still reports a working network. Do not reuse the proof.
    const interrupted = stream && typeof stream.readyState === 'number' && stream.readyState !== 1
    if (kind === 'modified' || navigator.onLine === false || interrupted || (unavailable && !serverDown)) invalidate()
    serverDown = unavailable
    const text = client.contentManager?.lastKnownDiskText
    if (hash && typeof text === 'string' && checked !== text && globalThis.crypto?.subtle) {
      checked = text
      verify(text, hash, ++generation)
    }
    if (problem === 'conflict') return problem
    if (offline) return 'offline'
    if (typeof text === 'string' && confirmed === text) return 'synced'
    return problem || 'local'
  }
}
