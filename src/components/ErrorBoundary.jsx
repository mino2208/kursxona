import { Component } from 'react'
import { exportData } from '../db/store.js'
import { downloadText } from '../lib/download.js'
import { today } from '../lib/dates.js'

export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props)
    this.state = { error: null }
  }

  static getDerivedStateFromError(error) {
    return { error }
  }

  componentDidCatch(error, info) {
    console.error('Kursxona xatosi:', error, info?.componentStack)
  }

  render() {
    const { error } = this.state
    if (!error) return this.props.children
    const chunk = /Failed to fetch dynamically imported module|Loading chunk|Importing a module script failed/i.test(String(error?.message))
    return (
      <div className="err-page" role="alert">
        <h1 className="page-title">{chunk ? 'Ilova yangilangan' : 'Sahifani ochib bo‘lmadi'}</h1>
        <p className="muted">
          {chunk
            ? 'Ilovaning yangi versiyasi chiqqan. Sahifani qayta yuklang.'
            : "Kutilmagan xato yuz berdi. Ma'lumotlaringiz joyida — boshqa bo'limlarda ishlashda davom etishingiz mumkin."}
        </p>
        {!chunk && <pre className="code-block">{String(error?.message || error)}</pre>}
        <div className="row">
          <button type="button" className="btn btn-primary" onClick={() => (chunk ? window.location.reload() : this.setState({ error: null }))}>
            {chunk ? 'Qayta yuklash' : 'Qayta urinish'}
          </button>
          <a className="btn" href="#/">
            Bosh sahifa
          </a>
          <button
            type="button"
            className="btn"
            onClick={() => downloadText(`kursxona-zaxira-${today()}.json`, JSON.stringify(exportData()), 'application/json')}
          >
            Zaxira nusxa yuklab olish
          </button>
        </div>
      </div>
    )
  }
}
