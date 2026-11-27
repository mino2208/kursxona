import { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react'
import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react'
import Modal from '../components/Modal.jsx'

const ToastCtx = createContext(null)
const ConfirmCtx = createContext(null)

export function UIProvider({ children }) {
  const [toasts, setToasts] = useState([])
  const seq = useRef(0)

  const dismiss = useCallback((id) => setToasts((t) => t.filter((x) => x.id !== id)), [])
  const push = useCallback(
    (type, text, ms = 3800) => {
      const id = ++seq.current
      setToasts((t) => [...t.slice(-3), { id, type, text }])
      setTimeout(() => dismiss(id), type === 'error' ? Math.max(ms, 6000) : ms)
    },
    [dismiss],
  )
  const toast = useMemo(
    () => ({
      success: (t) => push('success', t),
      error: (t) => push('error', t),
      info: (t) => push('info', t),
    }),
    [push],
  )

  const [dialog, setDialog] = useState(null)
  const confirm = useCallback(
    (opts) =>
      new Promise((resolve) => {
        setDialog({ ...opts, resolve })
      }),
    [],
  )
  const close = (v) => {
    dialog?.resolve(v)
    setDialog(null)
  }

  return (
    <ToastCtx.Provider value={toast}>
      <ConfirmCtx.Provider value={confirm}>
        {children}
        <Modal
          open={!!dialog}
          onClose={() => close(false)}
          title={dialog?.title || 'Tasdiqlang'}
          size="sm"
          footer={
            <>
              <button type="button" className="btn" onClick={() => close(false)}>
                {dialog?.cancelText || 'Bekor qilish'}
              </button>
              <button type="button" className={dialog?.danger ? 'btn btn-danger-solid' : 'btn btn-primary'} onClick={() => close(true)} autoFocus>
                {dialog?.confirmText || 'Tasdiqlash'}
              </button>
            </>
          }
        >
          {typeof dialog?.message === 'string' ? <p>{dialog.message}</p> : dialog?.message}
        </Modal>
        <div className="toasts" role="status" aria-live="polite">
          {toasts.map((t) => (
            <div key={t.id} className={`toast ${t.type}`}>
              {t.type === 'success' ? <CheckCircle2 /> : t.type === 'error' ? <AlertCircle /> : <Info />}
              <span>{t.text}</span>
              <button type="button" aria-label="Yopish" onClick={() => dismiss(t.id)}>
                <X size={16} />
              </button>
            </div>
          ))}
        </div>
      </ConfirmCtx.Provider>
    </ToastCtx.Provider>
  )
}

export const useToast = () => useContext(ToastCtx)
export const useConfirm = () => useContext(ConfirmCtx)
