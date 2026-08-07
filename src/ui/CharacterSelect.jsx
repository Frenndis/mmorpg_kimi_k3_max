import { useState } from 'react'
import { CLASSES } from '../game/data/classes.js'
import { Game } from '../game/Game.js'
import { GameButton } from './primitives.jsx'

export default function CharacterSelect({ onEnter }) {
  const [save] = useState(() => Game.loadSave())
  const [name, setName] = useState(save?.name || '')
  const [cls, setCls] = useState(save?.cls || null)
  const [entering, setEntering] = useState(false)

  const canEnter = name.trim().length > 0 && cls && !entering
  const canContinue = save && cls === save.cls && !entering

  const enter = async (withSave) => {
    if (!(withSave ? canContinue : canEnter)) return
    setEntering(true)
    try {
      await onEnter(withSave ? save.name : name.trim(), withSave ? save.cls : cls, withSave ? save : null)
    } finally {
      setEntering(false)
    }
  }

  const deleteSave = () => {
    try {
      localStorage.removeItem('emberfall_save_v4')
      localStorage.removeItem('emberfall_save_v3')
      localStorage.removeItem('emberfall_save_v2')
      localStorage.removeItem('emberfall_save_v1')
    } catch { /* ignore */ }
    window.location.reload()
  }

  return (
    <main className="char-select" aria-labelledby="character-select-title">
      <div className="cs-inner">
        <header className="cs-header">
          <div className="cs-kicker">DAWNREACH FIELD REGISTRY</div>
          <h1 className="cs-title" id="character-select-title">EMBERFALL</h1>
          <div className="cs-header-rule" aria-hidden="true" />
        </header>
        <div className="cs-tagline">A Classic Realm</div>

        <section className="cs-panel" aria-label="Create character">
        <div className="cs-name-row">
          <label className="cs-label" htmlFor="cs-name">Character Name</label>
          <input
            id="cs-name"
            className="cs-name-input"
            value={name}
            maxLength={12}
            placeholder="Name your hero"
            autoFocus
            onChange={(e) => setName(e.target.value.replace(/[^a-zA-Z]/g, ''))}
            onKeyDown={(e) => { if (e.key === 'Enter') enter(false) }}
          />
        </div>

        <div className="cs-classes" role="radiogroup" aria-label="Choose a class">
          {Object.values(CLASSES).map((c) => (
            <button
              type="button"
              key={c.id}
              className={`cs-class-card ${cls === c.id ? 'selected' : ''}`}
              role="radio"
              aria-checked={cls === c.id}
              style={{ '--class-color': c.color }}
              onClick={() => setCls(c.id)}
            >
              <div className="cs-class-name" style={{ color: c.color }}>{c.name}</div>
              <div className="cs-class-desc">{c.desc}</div>
              <div className="cs-class-stats">
                <span>STR {c.baseStats.str}</span>
                <span>AGI {c.baseStats.agi}</span>
                <span>INT {c.baseStats.int}</span>
                <span>STA {c.baseStats.sta}</span>
                <span>SPI {c.baseStats.spi}</span>
              </div>
              <div className="cs-class-resource">
                Uses {c.resource === 'rage' ? 'Rage' : c.resourceLabel || 'Mana'}
              </div>
            </button>
          ))}
        </div>
        </section>

        <GameButton className="cs-enter" disabled={!canEnter} onClick={() => enter(false)}>
          {entering ? 'Entering...' : 'Enter World'}
        </GameButton>
        {save && (
          <>
            <GameButton className="cs-continue" disabled={!canContinue} onClick={() => enter(true)}>
              {entering ? 'Entering...' : `Continue: ${save.name} — Level ${save.level} ${CLASSES[save.cls]?.name || ''}`}
            </GameButton>
            <button type="button" className="cs-delete-save" onClick={deleteSave}>
              Delete saved character
            </button>
          </>
        )}
        <div className="cs-note">
          Progress saves automatically to this browser. Connects to the realm automatically if the server is running (npm run server).
        </div>
      </div>
    </main>
  )
}
