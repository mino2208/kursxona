const KEY = 'kursxona:theme'

export function getThemePref() {
  try {
    return localStorage.getItem(KEY) || 'system'
  } catch {
    return 'system'
  }
}

export function applyTheme(pref = getThemePref()) {
  let dark = pref === 'dark'
  if (pref === 'system') {
    try {
      dark = window.matchMedia('(prefers-color-scheme: dark)').matches
    } catch {
      dark = false
    }
  }
  document.documentElement.dataset.theme = dark ? 'dark' : 'light'
}

export function setThemePref(pref) {
  try {
    localStorage.setItem(KEY, pref)
  } catch {
    /* saqlanmasa ham joriy oynada qo'llanadi */
  }
  applyTheme(pref)
}

export function watchSystemTheme() {
  try {
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    const h = () => {
      if (getThemePref() === 'system') applyTheme('system')
    }
    if (mq.addEventListener) mq.addEventListener('change', h)
    else if (mq.addListener) mq.addListener(h)
  } catch {
    /* eski brauzer */
  }
}
