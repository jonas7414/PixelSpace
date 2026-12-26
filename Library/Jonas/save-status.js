// Observe the current Space's existing event stream. A local pageSaved or a
// worker sync cycle alone does not acknowledge a particular revision.
export function watchRevision(client, signal, refresh) {
  const path = client.currentPath()
  let stream, hash, checked, confirmed, problem, generation = 0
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
    const rev = data.revision
    hash = data.action === 'change' && rev?.algorithm === 'sha256' ? rev.hash : undefined
    refresh()
  }
  function connect() {
    const next = client.realtimeEvents?.source
    if (next === stream) return
    invalidate()
    stream?.removeEventListener('message', receive)
    stream = next
    stream?.addEventListener('message', receive)
  }
  function worker(event) {
    if (!active() || !event.source || event.source !== navigator.serviceWorker?.controller) return
    const data = event.data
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
  signal.addEventListener('abort', () => stream?.removeEventListener('message', receive), {once:true})
  return kind => {
    if (!active()) return 'local'
    connect()
    // Reconnecting does not establish which changes occurred in the gap.
    if (kind === 'modified' || navigator.onLine === false) invalidate()
    const text = client.contentManager?.lastKnownDiskText
    if (hash && typeof text === 'string' && checked !== text && globalThis.crypto?.subtle) {
      checked = text
      verify(text, hash, ++generation)
    }
    if (problem === 'conflict') return problem
    if (navigator.onLine === false) return 'offline'
    if (typeof text === 'string' && confirmed === text) return 'synced'
    if (client.ui?.viewState?.isOnline === false && stream?.readyState !== 1) return 'offline'
    return problem || 'local'
  }
}
