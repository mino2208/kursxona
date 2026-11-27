import '@fontsource/inter/latin-400.css'
import '@fontsource/inter/latin-500.css'
import '@fontsource/inter/latin-600.css'
import '@fontsource/inter/latin-700.css'
import '@fontsource/spectral/latin-600.css'
import '@fontsource/jetbrains-mono/latin-400.css'
import './styles/app.css'

import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App.jsx'
import { initStore } from './db/store.js'
import { initRemote } from './db/remote.js'
import { SERVER_MODE } from './lib/mode.js'
import { applyTheme, watchSystemTheme } from './lib/theme.js'

applyTheme()
watchSystemTheme()

const root = createRoot(document.getElementById('root'))

// Server rejimida ma'lumotlar serverdan keladi, aks holda — shu brauzerdagi bazadan
const boot = SERVER_MODE ? initRemote() : initStore()

boot
  .then(() => {
    root.render(
      <StrictMode>
        <App />
      </StrictMode>,
    )
  })
  .catch((err) => {
    console.error(err)
    root.render(
      <div className="err-page">
        <h1 className="page-title">{SERVER_MODE ? "Serverga ulanib bo'lmadi" : "Ma'lumotlar bazasini ochib bo'lmadi"}</h1>
        <p className="muted">{String(err?.message || err)}</p>
        <button type="button" className="btn btn-primary" onClick={() => window.location.reload()}>
          Qayta yuklash
        </button>
      </div>,
    )
  })
