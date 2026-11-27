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
import { applyTheme, watchSystemTheme } from './lib/theme.js'

applyTheme()
watchSystemTheme()

const root = createRoot(document.getElementById('root'))

initStore()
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
        <h1 className="page-title">Ma&apos;lumotlar bazasini ochib bo&apos;lmadi</h1>
        <p className="muted">{String(err?.message || err)}</p>
        <button type="button" className="btn btn-primary" onClick={() => window.location.reload()}>
          Qayta yuklash
        </button>
      </div>,
    )
  })
