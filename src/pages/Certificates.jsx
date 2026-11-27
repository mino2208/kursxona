import { useMemo, useState } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import { Plus, Printer, Trash2 } from 'lucide-react'
import { useTable, useById } from '../db/hooks.js'
import { useScope } from '../db/lookups.js'
import { PageHeader, Panel, Empty } from '../components/ui.jsx'
import DataTable, { stop } from '../components/DataTable.jsx'
import { EntityModal } from '../components/Form.jsx'
import { useToast, useConfirm } from '../context/UI.jsx'
import { insert, remove, transaction, rows } from '../db/store.js'
import { nextCertificateNo, averageExamPercent, changeEnrollment } from '../logic/academic.js'
import { today } from '../lib/dates.js'
import { fmtDate, fmtPhone } from '../lib/format.js'

export function CertificateModal({ open, onClose, studentId = null }) {
  const students = useTable('students')
  const enrollments = useTable('enrollments')
  const groups = useById('groups')
  const { studentVisible } = useScope()
  const navigate = useNavigate()
  const groupsOf = (sid) => enrollments.filter((e) => e.student_id === sid && e.status !== 'sinov').map((e) => ({ value: e.group_id, label: `${groups.get(e.group_id)?.name} (${e.status})` }))
  const fields = [
    studentId ? null : { name: 'student_id', label: "O'quvchi", type: 'combo', required: true, span: true, options: students.filter(studentVisible).map((s) => ({ value: s.id, label: s.full_name, sub: fmtPhone(s.phone) })), onChange: (v, values, set) => set('group_id', null) },
    {
      name: 'group_id',
      label: 'Tugatgan guruhi',
      type: 'select',
      required: true,
      span: true,
      options: (v) => groupsOf(studentId || v.student_id),
      onChange: (v, values, set) => {
        const avg = v ? averageExamPercent(studentId || values.student_id, v) : null
        if (avg != null) set('final_score', avg)
      },
    },
    { name: 'certificate_no', label: 'Sertifikat raqami', required: true, maxLength: 30 },
    { name: 'issued_at', label: 'Berilgan sana', type: 'date', required: true },
    { name: 'final_score', label: 'Yakuniy ball', type: 'number', min: 0, max: 999, hint: "Guruh tanlanganda imtihonlar o'rtachasi (%) taklif qilinadi" },
    { name: 'file_url', label: 'PDF havolasi', type: 'url', placeholder: 'https://… (ixtiyoriy)' },
    { name: 'finish', label: '', type: 'checkbox', checkLabel: "O'quvchining guruhdagi holatini «tugatgan» qilish", span: true },
  ].filter(Boolean)
  return (
    <EntityModal
      open={open}
      onClose={onClose}
      title="Sertifikat berish"
      fields={fields}
      initial={{ student_id: studentId, certificate_no: nextCertificateNo(today()), issued_at: today(), finish: true }}
      onSubmit={(v) => {
        const sid = studentId || v.student_id
        const c = transaction(() => {
          const cert = insert('certificates', { student_id: sid, group_id: v.group_id, certificate_no: v.certificate_no, issued_at: v.issued_at, final_score: v.final_score, file_url: v.file_url })
          if (v.finish) {
            const e = rows('enrollments').find((x) => x.student_id === sid && x.group_id === v.group_id)
            if (e && e.status !== 'tugatgan') changeEnrollment(e.id, { status: 'tugatgan', left_at: e.left_at || v.issued_at })
          }
          return cert
        })
        navigate(`/certificates/${c.id}`)
      }}
      successText="Sertifikat berildi"
      submitText="Berish"
    />
  )
}

export default function Certificates() {
  const certificates = useTable('certificates')
  const students = useById('students')
  const groups = useById('groups')
  const courses = useById('courses')
  const { studentVisible } = useScope()
  const navigate = useNavigate()
  const [add, setAdd] = useState(false)
  const toast = useToast()
  const confirm = useConfirm()

  const list = useMemo(() => certificates.filter((c) => students.get(c.student_id) && studentVisible(students.get(c.student_id))), [certificates, students, studentVisible])

  const del = async (c) => {
    const ok = await confirm({ title: "Sertifikatni o'chirish", message: `${c.certificate_no} raqamli sertifikat o'chiriladi.`, confirmText: "O'chirish", danger: true })
    if (!ok) return
    try {
      remove('certificates', c.id)
      toast.success("O'chirildi")
    } catch (e) {
      toast.error(e.message)
    }
  }

  const columns = [
    { key: 'certificate_no', label: 'Raqami', sortable: true, render: (c) => <b className="mono">{c.certificate_no}</b> },
    { key: 'student', label: "O'quvchi", primary: true, sortable: true, value: (c) => students.get(c.student_id)?.full_name, render: (c) => <Link to={`/students/${c.student_id}`} onClick={(e) => e.stopPropagation()}>{students.get(c.student_id)?.full_name}</Link> },
    { key: 'group', label: 'Guruh / kurs', value: (c) => groups.get(c.group_id)?.name, render: (c) => (<span>{groups.get(c.group_id)?.name}<span className="muted small" style={{ display: 'block' }}>{courses.get(groups.get(c.group_id)?.course_id)?.name}</span></span>) },
    { key: 'final_score', label: 'Ball', align: 'right', sortable: true, render: (c) => c.final_score ?? '—' },
    { key: 'issued_at', label: 'Berilgan', sortable: true, render: (c) => fmtDate(c.issued_at) },
    { key: 'actions', label: '', csv: false, render: (c) => (<><Link className="btn btn-sm" to={`/certificates/${c.id}`} onClick={(e) => e.stopPropagation()}><Printer /> Chop etish</Link><button type="button" className="btn btn-sm btn-ghost btn-icon" aria-label="O'chirish" onClick={stop(() => del(c))}><Trash2 /></button></>) },
  ]

  return (
    <div className="stack">
      <PageHeader
        title="Sertifikatlar"
        sub="Kursni tugatganlarga beriladigan sertifikatlar. Raqam avtomatik: KX-yil-tartib raqam."
        actions={
          <button type="button" className="btn btn-primary" onClick={() => setAdd(true)}>
            <Plus /> Sertifikat berish
          </button>
        }
      />
      <Panel flush>
        <DataTable rows={list} columns={columns} search={(c) => `${c.certificate_no} ${students.get(c.student_id)?.full_name}`} initialSort={{ key: 'issued_at', dir: -1 }} onRowClick={(c) => navigate(`/certificates/${c.id}`)} exportName="sertifikatlar" empty={<Empty title="Sertifikat berilmagan" />} />
      </Panel>
      <CertificateModal open={add} onClose={() => setAdd(false)} />
    </div>
  )
}
