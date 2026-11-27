import { useEffect, useId, useLayoutEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'

// Ochiq oynalar to'plami: Esc faqat eng yuqoridagisini yopadi
const stack = []

export default function Modal({ open, onClose, title, children, footer, size = 'md', onSubmit, busy = false, initialFocus = true }) {
  const id = useId()
  const ref = useRef(null)
  const closeRef = useRef(onClose)
  useLayoutEffect(() => {
    closeRef.current = onClose
  })

  useEffect(() => {
    if (!open) return undefined
    const token = {}
    stack.push(token)
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const prevFocus = document.activeElement
    const onKey = (e) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return
      if (stack[stack.length - 1] !== token) return
      e.preventDefault()
      closeRef.current?.()
    }
    document.addEventListener('keydown', onKey)
    if (initialFocus) {
      requestAnimationFrame(() => {
        const root = ref.current
        if (!root || root.contains(document.activeElement)) return
        const el = root.querySelector('[autofocus], [data-autofocus], .modal-body input:not([type=hidden]):not([disabled]), .modal-body select, .modal-body textarea, .modal-body button')
        ;(el || root).focus({ preventScroll: true })
      })
    }
    return () => {
      document.removeEventListener('keydown', onKey)
      const i = stack.indexOf(token)
      if (i >= 0) stack.splice(i, 1)
      if (!stack.length) document.body.style.overflow = prevOverflow
      if (prevFocus && typeof prevFocus.focus === 'function' && document.contains(prevFocus)) prevFocus.focus({ preventScroll: true })
    }
  }, [open, initialFocus])

  if (!open) return null

  const Tag = onSubmit ? 'form' : 'div'
  const content = (
    <div
      className="modal-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !busy) onClose?.()
      }}
    >
      <Tag
        ref={ref}
        className={`modal ${size}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={id}
        tabIndex={-1}
        onSubmit={onSubmit}
        noValidate={onSubmit ? true : undefined}
      >
        <div className="modal-head">
          <h2 className="modal-title" id={id}>
            {title}
          </h2>
          <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label="Yopish" onClick={() => onClose?.()} disabled={busy}>
            <X />
          </button>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </Tag>
    </div>
  )
  return createPortal(content, document.body)
}
