import { useMemo, useState } from 'react'
import { ChevronLeft, ChevronRight, Download } from 'lucide-react'
import { SearchInput } from './Form.jsx'
import { Empty } from './ui.jsx'
import { matches } from '../lib/format.js'
import { downloadCSV } from '../lib/download.js'

function cmp(a, b) {
  if (a == null && b == null) return 0
  if (a == null) return 1
  if (b == null) return -1
  if (typeof a === 'number' && typeof b === 'number') return a - b
  return String(a).localeCompare(String(b), 'uz', { numeric: true, sensitivity: 'base' })
}

/**
 * columns: [{ key, label, render(row), value(row), sortable, align: 'right', primary, hideSm, csv(row), className }]
 */
export default function DataTable({
  rows,
  columns,
  rowKey = (r) => r.id,
  search,
  searchPlaceholder = 'Qidirish…',
  initialSort = null,
  pageSize = 25,
  onRowClick,
  toolbar,
  empty,
  exportName,
  footer,
  rowClassName,
  stackable = true,
  hideSearch = false,
}) {
  const [q, setQ] = useState('')
  const [sort, setSort] = useState(initialSort)
  const [page, setPage] = useState(0)

  const filtered = useMemo(() => {
    if (!q.trim() || !search) return rows
    return rows.filter((r) => matches(search(r), q))
  }, [rows, q, search])

  const sorted = useMemo(() => {
    if (!sort) return filtered
    const col = columns.find((c) => c.key === sort.key)
    if (!col) return filtered
    const get = col.value || ((r) => r[col.key])
    return [...filtered].sort((a, b) => cmp(get(a), get(b)) * sort.dir)
  }, [filtered, sort, columns])

  const pages = Math.max(1, Math.ceil(sorted.length / pageSize))
  const p = Math.min(page, pages - 1)
  const view = sorted.slice(p * pageSize, (p + 1) * pageSize)

  const toggleSort = (c) => {
    if (!c.sortable) return
    setSort((s) => (s && s.key === c.key ? (s.dir === 1 ? { key: c.key, dir: -1 } : null) : { key: c.key, dir: 1 }))
  }

  const exportCsv = () => {
    const cols = columns.filter((c) => c.csv !== false && c.label)
    const data = sorted.map((r) => cols.map((c) => (typeof c.csv === 'function' ? c.csv(r) : c.value ? c.value(r) : r[c.key])))
    downloadCSV(exportName, cols.map((c) => c.label), data)
  }

  const showTools = (search && !hideSearch) || toolbar || exportName
  const visible = columns.filter((c) => !c.hidden)

  return (
    <div>
      {showTools && (
        <div className="table-tools no-print">
          {search && !hideSearch && <SearchInput value={q} onChange={(v) => { setQ(v); setPage(0) }} placeholder={searchPlaceholder} />}
          {toolbar}
          {exportName && (
            <button type="button" className="btn btn-sm btn-ghost" onClick={exportCsv} disabled={!sorted.length} title="Excel uchun CSV fayl">
              <Download /> CSV
            </button>
          )}
        </div>
      )}
      {!sorted.length ? (
        empty || <Empty title={q ? 'Hech narsa topilmadi' : "Hozircha yozuv yo'q"}>{q ? "Qidiruv so'zini o'zgartirib ko'ring." : null}</Empty>
      ) : (
        <div className="table-wrap">
          <table className={`dt${stackable ? ' stackable' : ''}`}>
            <thead>
              <tr>
                {visible.map((c) => (
                  <th
                    key={c.key}
                    className={`${c.align === 'right' ? 'num' : ''} ${c.sortable ? 'sortable' : ''}`}
                    onClick={() => toggleSort(c)}
                    aria-sort={sort?.key === c.key ? (sort.dir === 1 ? 'ascending' : 'descending') : undefined}
                    scope="col"
                  >
                    {c.label}
                    {c.sortable && <span className="sort-ind" aria-hidden>{sort?.key === c.key ? (sort.dir === 1 ? '↑' : '↓') : ''}</span>}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {view.map((r) => (
                <tr
                  key={rowKey(r)}
                  className={`${onRowClick ? 'clickable' : ''} ${rowClassName ? rowClassName(r) || '' : ''}`}
                  onClick={onRowClick ? () => onRowClick(r) : undefined}
                  tabIndex={onRowClick ? 0 : undefined}
                  onKeyDown={
                    onRowClick
                      ? (e) => {
                          if (e.key === 'Enter' && e.target === e.currentTarget) onRowClick(r)
                        }
                      : undefined
                  }
                >
                  {visible.map((c) => (
                    <td
                      key={c.key}
                      data-label={c.label}
                      className={[c.align === 'right' ? 'num' : '', c.primary ? 'primary' : '', c.hideSm ? 'hide-sm' : '', c.key === 'actions' ? 'actions' : '', c.className || ''].join(' ').trim() || undefined}
                    >
                      {c.render ? c.render(r) : r[c.key] ?? '—'}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
            {footer && <tfoot>{footer}</tfoot>}
          </table>
        </div>
      )}
      {sorted.length > pageSize && (
        <div className="table-foot no-print">
          <span>
            {p * pageSize + 1}–{Math.min((p + 1) * pageSize, sorted.length)} / {sorted.length}
          </span>
          <div className="pager">
            <button type="button" className="btn btn-sm btn-icon" onClick={() => setPage(p - 1)} disabled={p === 0} aria-label="Oldingi sahifa">
              <ChevronLeft />
            </button>
            <span className="num">
              {p + 1} / {pages}
            </span>
            <button type="button" className="btn btn-sm btn-icon" onClick={() => setPage(p + 1)} disabled={p >= pages - 1} aria-label="Keyingi sahifa">
              <ChevronRight />
            </button>
          </div>
        </div>
      )}
      {sorted.length > 0 && sorted.length <= pageSize && rows.length > 8 && (
        <div className="table-foot no-print">
          <span>Jami: {sorted.length}</span>
        </div>
      )}
    </div>
  )
}

/** Amallar ustuni uchun tugmalarni qatordan ajratadi */
export function stop(fn) {
  return (e) => {
    e.stopPropagation()
    fn(e)
  }
}
