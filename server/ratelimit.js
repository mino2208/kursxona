// Xotiradagi oddiy cheklagich: ma'lum vaqt oynasida nechta muvaffaqiyatsiz urinishga ruxsat.
// Parolni terib topishga (brute force) qarshi: telefon raqam va IP bo'yicha alohida.

export function createLimiter({ limit, windowMs, maxKeys = 10000, now = () => Date.now() }) {
  const hits = new Map() // key -> { count, resetAt }

  function entry(key) {
    const t = now()
    let e = hits.get(key)
    if (e && e.resetAt <= t) {
      hits.delete(key)
      e = null
    }
    return e
  }

  function prune() {
    const t = now()
    for (const [k, e] of hits) if (e.resetAt <= t) hits.delete(k)
    // Juda ko'p kalit bo'lsa (hujum), eng eskilarini tashlaymiz — xotira cheksiz o'smasin
    while (hits.size > maxKeys) hits.delete(hits.keys().next().value)
  }

  return {
    /** Bloklangan bo'lsa — necha millisekunddan keyin qayta urinish mumkin; aks holda 0 */
    blockedFor(key) {
      const e = entry(key)
      return e && e.count >= limit ? e.resetAt - now() : 0
    },
    fail(key) {
      const e = entry(key)
      if (e) e.count++
      else {
        hits.set(key, { count: 1, resetAt: now() + windowMs })
        if (hits.size > maxKeys) prune()
      }
    },
    /** Oldindan sanalgan urinishni qaytarib olish (muvaffaqiyatli bo'lsa) */
    undo(key) {
      const e = entry(key)
      if (e && --e.count <= 0) hits.delete(key)
    },
    reset(key) {
      hits.delete(key)
    },
    prune,
    size: () => hits.size,
  }
}
