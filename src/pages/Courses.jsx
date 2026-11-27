import { useMemo, useState } from 'react'
import { Plus, Pencil, Trash2 } from 'lucide-react'
import { useTable, useById } from '../db/hooks.js'
import { PageHeader, Panel, Tabs, Badge, Empty } from '../components/ui.jsx'
import DataTable, { stop } from '../components/DataTable.jsx'
import { EntityModal } from '../components/Form.jsx'
import { useToast, useConfirm } from '../context/UI.jsx'
import { insert, update, remove } from '../db/store.js'
import { enumOptions } from '../db/schema.js'
import { fmtMoney, cap } from '../lib/format.js'

export default function Courses() {
  const courses = useTable('courses')
  const categoriesList = useTable('course_categories')
  const categories = useById('course_categories')
  const groups = useTable('groups')
  const [tab, setTab] = useState('courses')
  const [edit, setEdit] = useState(undefined)
  const [editCat, setEditCat] = useState(undefined)
  const toast = useToast()
  const confirm = useConfirm()

  const groupCount = useMemo(() => {
    const m = new Map()
    for (const g of groups) if (g.status === 'faol' || g.status === 'yangi') m.set(g.course_id, (m.get(g.course_id) || 0) + 1)
    return m
  }, [groups])

  const del = async (table, row, label) => {
    const ok = await confirm({ title: `${label}ni o'chirish`, message: `«${row.name}» o'chiriladi.`, confirmText: "O'chirish", danger: true })
    if (!ok) return
    try {
      remove(table, row.id)
      toast.success("O'chirildi")
    } catch (e) {
      toast.error(e.message)
    }
  }

  const courseFields = [
    { name: 'name', label: 'Kurs nomi', required: true, span: true, maxLength: 150 },
    { name: 'category_id', label: "Yo'nalish", type: 'select', required: true, options: categoriesList.map((c) => ({ value: c.id, label: c.name })), hint: categoriesList.length ? null : "Avval «Yo'nalishlar» bo'limida yo'nalish qo'shing" },
    { name: 'level', label: 'Daraja', type: 'select', options: enumOptions('courses.level') },
    { name: 'duration_months', label: 'Davomiyligi', type: 'number', suffix: 'oy', required: true, min: 1, max: 60 },
    { name: 'lessons_per_week', label: 'Haftasiga darslar', type: 'number', required: true, min: 1, max: 7 },
    { name: 'lesson_minutes', label: 'Dars davomiyligi', type: 'number', suffix: 'daqiqa', required: true, min: 15, max: 600 },
    { name: 'monthly_price', label: 'Oylik narx', type: 'money', required: true, min: 0 },
    { name: 'description', label: 'Tavsif', type: 'textarea', span: true, rows: 2 },
    { name: 'is_active', label: 'Faol', type: 'checkbox', checkLabel: "Faol (yangi guruh ochishda ko'rinadi)", span: true },
  ]
  const catFields = [
    { name: 'name', label: "Yo'nalish nomi", required: true, span: true, maxLength: 100 },
    { name: 'description', label: 'Tavsif', type: 'textarea', span: true, rows: 2 },
  ]

  const courseCols = [
    { key: 'name', label: 'Kurs', primary: true, sortable: true, render: (c) => (<span><b>{c.name}</b><span className="muted small" style={{ display: 'block' }}>{categories.get(c.category_id)?.name}</span></span>), csv: (c) => c.name },
    { key: 'level', label: 'Daraja', render: (c) => (c.level ? cap(c.level) : '—') },
    { key: 'duration_months', label: 'Davomiyligi', align: 'right', sortable: true, render: (c) => `${c.duration_months} oy` },
    { key: 'lessons', label: 'Darslar', render: (c) => `haftasiga ${c.lessons_per_week}, ${c.lesson_minutes} daqiqa`, csv: (c) => `${c.lessons_per_week}x${c.lesson_minutes}` },
    { key: 'monthly_price', label: 'Oylik narx', align: 'right', sortable: true, render: (c) => fmtMoney(c.monthly_price) },
    { key: 'groups', label: 'Faol guruhlar', align: 'right', value: (c) => groupCount.get(c.id) || 0, render: (c) => groupCount.get(c.id) || '—' },
    { key: 'is_active', label: 'Holat', render: (c) => (c.is_active ? <Badge tone="ok">Faol</Badge> : <Badge>Yopilgan</Badge>), csv: (c) => (c.is_active ? 'faol' : 'yopilgan') },
    { key: 'actions', label: '', csv: false, render: (c) => (<><button type="button" className="btn btn-sm btn-ghost btn-icon" aria-label="Tahrirlash" onClick={stop(() => setEdit(c))}><Pencil /></button><button type="button" className="btn btn-sm btn-ghost btn-icon" aria-label="O'chirish" onClick={stop(() => del('courses', c, 'Kurs'))}><Trash2 /></button></>) },
  ]
  const catCols = [
    { key: 'name', label: "Yo'nalish", primary: true, sortable: true, render: (c) => <b>{c.name}</b> },
    { key: 'description', label: 'Tavsif', render: (c) => c.description || '—' },
    { key: 'count', label: 'Kurslar', align: 'right', render: (c) => courses.filter((x) => x.category_id === c.id).length },
    { key: 'actions', label: '', csv: false, render: (c) => (<><button type="button" className="btn btn-sm btn-ghost btn-icon" aria-label="Tahrirlash" onClick={stop(() => setEditCat(c))}><Pencil /></button><button type="button" className="btn btn-sm btn-ghost btn-icon" aria-label="O'chirish" onClick={stop(() => del('course_categories', c, "Yo'nalish"))}><Trash2 /></button></>) },
  ]

  return (
    <div className="stack">
      <PageHeader
        title="Kurslar"
        sub="Kurs — narx va davomiylik shabloni. Har bir guruh kurs asosida ochiladi."
        actions={
          tab === 'courses' ? (
            <button type="button" className="btn btn-primary" onClick={() => setEdit(null)}>
              <Plus /> Yangi kurs
            </button>
          ) : (
            <button type="button" className="btn btn-primary" onClick={() => setEditCat(null)}>
              <Plus /> Yangi yo&apos;nalish
            </button>
          )
        }
      />
      <div>
        <Tabs tabs={[{ value: 'courses', label: 'Kurslar', count: courses.length }, { value: 'cats', label: "Yo'nalishlar", count: categoriesList.length }]} value={tab} onChange={setTab} />
        <Panel flush>
          {tab === 'courses' ? (
            <DataTable rows={courses} columns={courseCols} search={(c) => `${c.name} ${categories.get(c.category_id)?.name}`} initialSort={{ key: 'name', dir: 1 }} onRowClick={(c) => setEdit(c)} exportName="kurslar" empty={<Empty title="Kurs yo'q">Birinchi kursni qo&apos;shing: nomi, narxi va davomiyligi.</Empty>} />
          ) : (
            <DataTable rows={categoriesList} columns={catCols} initialSort={{ key: 'name', dir: 1 }} onRowClick={(c) => setEditCat(c)} empty={<Empty title="Yo'nalish yo'q" />} />
          )}
        </Panel>
      </div>
      <EntityModal
        open={edit !== undefined}
        onClose={() => setEdit(undefined)}
        title={edit ? 'Kursni tahrirlash' : 'Yangi kurs'}
        fields={courseFields}
        initial={edit || { duration_months: 6, lessons_per_week: 3, lesson_minutes: 90, is_active: true, category_id: categoriesList[0]?.id }}
        onSubmit={(v) => (edit ? update('courses', edit.id, v) : insert('courses', v))}
        successText={edit ? 'Kurs saqlandi' : "Kurs qo'shildi"}
        size="lg"
      />
      <EntityModal
        open={editCat !== undefined}
        onClose={() => setEditCat(undefined)}
        title={editCat ? "Yo'nalishni tahrirlash" : "Yangi yo'nalish"}
        fields={catFields}
        initial={editCat || {}}
        onSubmit={(v) => (editCat ? update('course_categories', editCat.id, v) : insert('course_categories', v))}
        successText="Saqlandi"
      />
    </div>
  )
}
