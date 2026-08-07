import { useEffect, useState } from 'react'
import { useStore } from '../state/store.js'
import { getGame } from '../game/Game.js'
import { QUESTS } from '../game/data/quests.js'
import { ITEM_TEMPLATES } from '../game/data/items.js'
import { Panel, GameButton, Money } from './primitives.jsx'
import { rarityColor } from './util.js'

function RewardItems({ ids }) {
  if (!ids?.length) return null
  return (
    <div className="quest-rewards-items">
      {ids.map((id) => {
        const tpl = ITEM_TEMPLATES[id]
        return tpl ? (
          <span key={id} className="quest-reward-item" style={{ color: rarityColor(tpl) }}>
            {tpl.name}
          </span>
        ) : null
      })}
    </div>
  )
}

export default function DialogWindow() {
  const dialog = useStore((s) => s.dialog)
  const questState = useStore((s) => s.quests)
  const [detail, setDetail] = useState(null) // { qid, phase }
  const [chosen, setChosen] = useState(null)
  const game = getGame()

  // Reset the detail view whenever a different dialog opens.
  useEffect(() => {
    setDetail(null)
    setChosen(null)
  }, [dialog?.npcId])

  if (!dialog) return null
  const close = () => useStore.setState({ dialog: null })

  // Live phase for the open detail (offers refresh after accept/turn-in).
  const liveOffer = detail ? (dialog.offers || []).find((o) => o.qid === detail.qid) : null
  const livePhase = liveOffer?.phase || detail?.phase

  const renderDetail = () => {
    const q = QUESTS[detail.qid]
    if (!q) return null
    const chooseOne = q.rewards.chooseOne || []
    const st = questState?.[detail.qid]
    return (
      <div className="quest-detail">
        <div className="quest-detail-name">{q.name}</div>
        <div className="quest-detail-level">Level {q.level}</div>
        <p className="quest-text">{q.text}</p>
        <div className="quest-section">Objectives</div>
        <ul className="quest-objectives">
          {q.objectives.map((o, i) => {
            const prog = st ? Math.min(st.progress[i] || 0, o.count) : 0
            const done = st && prog >= o.count
            return (
              <li key={i} style={done ? { color: '#5dff6e' } : undefined}>
                {o.label}{o.count > 1 || st ? ` (${prog}/${o.count})` : ''}
              </li>
            )
          })}
        </ul>
        <div className="quest-section">Rewards</div>
        <div className="quest-rewards">
          {q.rewards.xp ? <div>{q.rewards.xp} XP</div> : null}
          {q.rewards.money ? <div><Money value={q.rewards.money} /></div> : null}
          <RewardItems ids={q.rewards.items} />
          {detail.phase === 'complete' && chooseOne.length > 0 && (
            <div className="choose-one">
              <div className="quest-section">Choose one:</div>
              {chooseOne.map((id) => {
                const tpl = ITEM_TEMPLATES[id]
                if (!tpl) return null
                return (
                  <button
                    type="button"
                    key={id}
                    className={`choose-one-item ${chosen === id ? 'selected' : ''}`}
                    style={{ color: rarityColor(tpl) }}
                    title={tpl.name}
                    onClick={() => setChosen(id)}
                  >
                    {tpl.name}
                  </button>
                )
              })}
            </div>
          )}
        </div>
        <div className="quest-detail-actions">
          {livePhase === 'available' && (
            <GameButton onClick={() => { game?.acceptQuest(detail.qid); setDetail(null) }}>
              Accept
            </GameButton>
          )}
          {livePhase === 'locked' && (
            <GameButton disabled>Requires level {q.level - 1}+</GameButton>
          )}
          {livePhase === 'complete' && (
            <GameButton
              disabled={chooseOne.length > 0 && !chosen}
              onClick={() => { game?.turnInQuest(detail.qid, chosen); setDetail(null); setChosen(null) }}
            >
              Complete
            </GameButton>
          )}
          <GameButton onClick={() => { setDetail(null); setChosen(null) }}>Back</GameButton>
        </div>
      </div>
    )
  }

  return (
    <Panel
      title={dialog.name}
      className="dialog-window interaction-surface"
      variant="rail"
      role="dialog"
      aria-label={`${dialog.name} conversation`}
      onClose={close}
    >
      {!detail ? (
        <>
          <p className="dialog-greeting">"{dialog.greeting}"</p>
          {(dialog.offers || []).map((o) => {
            const q = QUESTS[o.qid]
            if (!q) return null
            return (
              <button
                type="button"
                key={o.qid}
                className={`dialog-offer ${o.phase === 'locked' ? 'locked' : ''}`}
                aria-label={`${q.name}, level ${q.level}, ${o.phase}`}
                onClick={() => { setDetail(o); setChosen(null) }}
              >
                <span className={`offer-mark ${o.phase}`}>
                  {o.phase === 'complete' ? '?' : '!'}
                </span>
                <span className="offer-name">{q.name}</span>
                <span className="offer-level">(Level {q.level})</span>
              </button>
            )
          })}
          {(!dialog.offers || dialog.offers.length === 0) && (
            <div className="dialog-none">No tasks for you right now.</div>
          )}
        </>
      ) : (
        renderDetail()
      )}
    </Panel>
  )
}
