import { useEffect, useRef, useState } from 'react'
import { useStore } from '../state/store.js'

// How long the red "Interrupted" flash lingers after a cast is cut short
// before the bar disappears.
const INTERRUPT_FLASH_MS = 250

export default function CastBar() {
  const casting = useStore((s) => s.casting)
  const castInterruptedAt = useStore((s) => s.castInterruptedAt)
  const fillRef = useRef(null)
  const timeRef = useRef(null)
  const lastCasting = useRef(null) // keeps icon/name visible during the flash, after `casting` clears
  const [interrupted, setInterrupted] = useState(false)

  if (casting) lastCasting.current = casting

  // Drive the fill directly via rAF — no per-frame setState.
  useEffect(() => {
    if (!casting) return undefined
    let raf
    const tick = () => {
      const p = Math.min(1, (performance.now() - casting.start) / casting.duration)
      if (fillRef.current) fillRef.current.style.width = `${p * 100}%`
      if (timeRef.current) timeRef.current.textContent = `${Math.max(0, (casting.duration * (1 - p)) / 1000).toFixed(1)}s`
      if (p < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [casting])

  // The bar normally unmounts the instant `casting` clears. If it cleared
  // because the sim just called game.onCastInterrupted() (stamped within the
  // flash window below), hold it up a beat longer in a red "Interrupted"
  // state instead of vanishing. A normal cast COMPLETION never touches
  // castInterruptedAt, so this branch never fires then.
  useEffect(() => {
    if (casting) { setInterrupted(false); return undefined }
    const since = performance.now() - (castInterruptedAt || 0)
    if (!lastCasting.current || since < 0 || since >= INTERRUPT_FLASH_MS) return undefined
    setInterrupted(true)
    const t = setTimeout(() => setInterrupted(false), INTERRUPT_FLASH_MS - since)
    return () => clearTimeout(t)
  }, [casting, castInterruptedAt])

  if (!casting && !interrupted) return null
  const spell = casting || lastCasting.current
  return (
    <div className="cast-bar" role="status" aria-live="polite" aria-label={interrupted ? `${spell.name} interrupted` : `${spell.name} casting`}>
      <span className="cast-icon">{spell.icon}</span>
      <div className="cast-body">
        <div className="cast-name">{spell.name}</div>
        {/* Reuse the existing bar-rage red gradient for the interrupt flash
            instead of introducing new CSS. */}
        <div className={`bar ${interrupted ? 'bar-rage' : 'bar-cast'}`}>
          <div className="bar-fill" ref={fillRef} style={{ width: interrupted ? '100%' : '0%' }} />
          <span className="bar-text" ref={timeRef}>{interrupted ? 'Interrupted' : null}</span>
        </div>
      </div>
    </div>
  )
}
