import { useStore } from '../state/store.js'

export default function Toasts() {
  const toasts = useStore((s) => s.toasts)
  if (!toasts.length) return null
  return (
    <div className="toast-stack">
      {toasts.map((t) => (
        <div key={t.id} className={`toast toast-${t.kind || 'info'}`}>
          {t.text}
        </div>
      ))}
    </div>
  )
}
