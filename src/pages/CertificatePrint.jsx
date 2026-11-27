import { Link, useParams } from 'react-router-dom'
import { Printer } from 'lucide-react'
import { useRecord, useSettings } from '../db/hooks.js'
import { useAuth } from '../context/Auth.jsx'
import { useEmployeeNames } from '../db/lookups.js'
import { PageHeader, Empty } from '../components/ui.jsx'
import { fmtDateLong } from '../lib/format.js'

export default function CertificatePrint() {
  const { id } = useParams()
  const cert = useRecord('certificates', id)
  const student = useRecord('students', cert?.student_id)
  const group = useRecord('groups', cert?.group_id)
  const course = useRecord('courses', group?.course_id)
  const settings = useSettings()
  const names = useEmployeeNames()
  const { can, student: me } = useAuth()

  const allowed = cert && (can('certificates') || can('students') || (me && me.id === cert.student_id))
  if (!cert || !student || !allowed) return <Empty title="Sertifikat topilmadi" />

  return (
    <div className="stack">
      <div className="no-print">
        <PageHeader
          crumbs={can('certificates') ? [{ label: 'Sertifikatlar', to: '/certificates' }, { label: cert.certificate_no }] : null}
          title="Sertifikat"
          sub="Chop etishda A4 albom (gorizontal) formatini tanlang. PDF sifatida saqlash uchun printer o'rniga «PDF sifatida saqlash»ni tanlang."
          actions={
            <>
              {can('students') && (
                <Link className="btn" to={`/students/${student.id}`}>
                  O&apos;quvchi sahifasi
                </Link>
              )}
              <button type="button" className="btn btn-primary" onClick={() => window.print()}>
                <Printer /> Chop etish
              </button>
            </>
          }
        />
      </div>
      <div className="certificate print-landscape">
        <div className="certificate-frame">
          <div className="cert-center">{settings.centerName || 'Kursxona'}</div>
          <div>
            <div className="cert-title">SERTIFIKAT</div>
            <div className="cert-lead" style={{ marginTop: '1.5cqi' }}>
              Ushbu sertifikat
            </div>
          </div>
          <div className="cert-name">{student.full_name}</div>
          <div className="cert-course">
            «{course?.name || group?.name}» kursini muvaffaqiyatli tamomlagani uchun berildi
            {cert.final_score != null ? `. Yakuniy natija: ${cert.final_score} ball.` : '.'}
          </div>
          <div className="cert-meta">
            <div style={{ textAlign: 'left' }}>
              Sertifikat raqami
              <b>{cert.certificate_no}</b>
            </div>
            <div>
              Berilgan sana
              <b>{fmtDateLong(cert.issued_at)}</b>
            </div>
            <div style={{ textAlign: 'right' }}>
              <div className="cert-sign">
                O&apos;qituvchi
                <b>{names.get(group?.teacher_id) || ''}</b>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
