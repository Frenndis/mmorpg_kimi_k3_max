import { useEffect, useRef } from 'react'
import { useStore } from '../state/store.js'

export default function CastBar() {
  const casting = useStore((s) => s.casting)
  const fillRef = useRef(null)
  const timeRef = useRef(null)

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

  if (!casting) return null
  return (
    <div className="cast-bar">
      <span className="cast-icon">{casting.icon}</span>
      <div className="cast-body">
        <div className="cast-name">{casting.name}</div>
        <div className="bar bar-cast">
          <div className="bar-fill" ref={fillRef} style={{ width: '0%' }} />
          <span className="bar-text" ref={timeRef} />
        </div>
      </div>
    </div>
  )
}
