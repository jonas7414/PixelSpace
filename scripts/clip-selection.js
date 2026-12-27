void (async () => {
  try {
    const url = new URL(location.href)
    if (!/^https?:$/.test(url.protocol) || url.username || url.password) {
      return alert('請用無帳密的網頁網址。')
    }
    url.search = url.hash = ''
    const title = document.title.replace(/[\r\n\t\u2028\u2029]+/g, ' ').trim() || url.hostname
    const text = String(getSelection() ?? '').replace(/\r\n?/g, '\n')
    if (url.href.length > 2048 || title.length > 180 || text.length > 32000 ||
        /[\x00-\x08\x0b-\x1f\x7f\u202a-\u202e\u2066-\u2069]/.test(title + text)) {
      return alert('內容過長或含控制字元。')
    }
    const preview = text.length > 240 ? text.slice(0, 240) + '…' : text
    if (!confirm('複製剪藏至剪貼簿？\n' + url.href + '\n' + title + '\n' + preview)) return
    await navigator.clipboard.writeText(['PixelSpace Clip v1', url.href, title, text].join('\n'))
    alert('已複製，請至快速收件匣貼上剪藏。')
  } catch {
    alert('請改用手動複製與貼上。')
  }
})()
