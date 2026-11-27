import { today } from './dates.js'

export function downloadBlob(filename, blob) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}

export function downloadText(filename, text, type = 'text/plain;charset=utf-8') {
  downloadBlob(filename, new Blob([text], { type }))
}

/** Excel uchun CSV (UTF-8 BOM, nuqta-vergul ajratgich) */
export function downloadCSV(name, header, rows) {
  const esc = (v) => {
    if (v == null) return ''
    const s = String(v).replace(/\u00a0/g, ' ')
    return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  const text = '﻿' + [header, ...rows].map((r) => r.map(esc).join(';')).join('\r\n')
  downloadText(`${name}-${today()}.csv`, text, 'text/csv;charset=utf-8')
}
