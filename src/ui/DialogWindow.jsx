import { useEffect, useId, useRef, useState } from 'react'
import { useStore } from '../state/store.js'
import { getGame } from '../game/Game.js'
import { QUESTS } from '../game/data/quests.js'
import { ITEM_TEMPLATES } from '../game/data/items.js'
import { Panel, GameButton, Money, StatusBadge } from './primitives.jsx'
import QuestRewardItem from './QuestRewardItem.jsx'

function phaseLabel(phase) {
  if (phase === 'complete') return 'Ready'
  if (phase === 'locked') return 'Locked'
  return 'Available'
}

function phaseTone(phase) {
  if (phase === 'complete') return 'ready'
  if (phase === 'locked') return 'locked'
  return 'available'
}

export default function DialogWindow() {
  const dialog = useStore((s) => s.dialog)
  const questState = useStore((s) => s.quests)
  const player = useStore((s) => s.player)
  const [detail, setDetail] = useState(null) // { qid, phase }
  const [chosen, setChosen] = useState(null)
  const panelRef = useRef(null)
  const returnFocus = useRef(null)
  const game = getGame()
  const titleId = useId().replace(/:/g, '')
  const rewardGroup = useId().replace(/:/g, '')
  const dialogSignature = dialog
    ? `${dialog.npcId}|${(dialog.offers || []).map((offer) => `${offer.qid}:${offer.phase}`).join(',')}`
    : 'closed'

  // A refreshed dialog is a new transaction surface. This clears selections
  // from a previous NPC/quest before React can render stale reward state.
  useEffect(() => {
    if (dialogSignature === 'closed') {
      returnFocus.current?.focus?.()
      returnFocus.current = null
      return
    }
    if (!returnFocus.current && document.activeElement !== document.body) returnFocus.current = document.activeElement
    setDetail(null)
    setChosen(null)
  }, [dialog, dialogSignature])

  useEffect(() => {
    if (!dialog) return
    const focusTimer = setTimeout(() => {
      const first = panelRef.current?.querySelector('.dialog-offer, .quest-reward-card, .quest-detail-actions .game-button')
      first?.focus()
    }, 0)
    return () => clearTimeout(focusTimer)
  }, [dialog, dialogSignature, detail?.qid])

  useEffect(() => {
    setChosen(null)
  }, [detail?.qid, detail?.phase])

  if (!dialog) return null

  const close = () => {
    setDetail(null)
    setChosen(null)
    returnFocus.current?.focus?.()
    useStore.setState({ dialog: null })
  }

  const keepFocusInSurface = (event) => {
    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      close()
      return
    }
    if (event.key !== 'Tab') return
    const focusable = [...panelRef.current.querySelectorAll('button:not(:disabled), [tabindex]:not([tabindex="-1"]), input:not(:disabled)')]
    if (!focusable.length) return
    const first = focusable[0]
    const last = focusable[focusable.length - 1]
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault()
      last.focus()
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault()
      first.focus()
    }
  }

  const liveOffer = detail ? (dialog.offers || []).find((offer) => offer.qid === detail.qid) : null
  const livePhase = liveOffer?.phase || detail?.phase

  const renderObjectives = (q, state) => (
    <ul className="quest-objectives">
      {q.objectives.map((objective, index) => {
        const progress = state ? Math.min(state.progress?.[index] || 0, objective.count) : 0
        const done = progress >= objective.count
        return (
          <li key={`${q.id}-objective-${index}`} className={done ? 'obj-done' : 'obj-open'}>
            <span className="objective-state" aria-hidden="true">{done ? '✓' : '○'}</span>
            <span>{objective.label}</span>
            <span className="objective-count">{progress}/{objective.count}</span>
          </li>
        )
      })}
    </ul>
  )

  const renderDetail = () => {
    const q = QUESTS[detail.qid]
    if (!q) return null
    const chooseOne = q.rewards.chooseOne || []
    const fixedItems = q.rewards.items || []
    const state = questState?.[detail.qid]
    const phase = livePhase || detail.phase
    const selectable = phase === 'complete' && chooseOne.length > 0
    const canComplete = phase === 'complete' && (!chooseOne.length || !!chosen)
    const selectReward = (itemId) => setChosen(itemId)
    const moveRewardFocus = (nextIndex) => {
      // QuestRewardItem owns the actual DOM focus move; this callback remains
      // available for a future stateful focus indicator without changing the
      // selection contract.
      return nextIndex
    }

    return (
      <div className="quest-detail" data-quest-id={q.id}>
        <div className="quest-detail-heading">
          <div>
            <div className="quest-detail-name">{q.name}</div>
            <div className="quest-detail-level">Level {q.level}</div>
          </div>
          <StatusBadge tone={phaseTone(phase)}>{phaseLabel(phase)}</StatusBadge>
        </div>
        <p className="quest-text">{q.text}</p>

        <div className="quest-section">Objectives</div>
        {renderObjectives(q, state)}

        <div className="quest-section">Rewards</div>
        <div className="quest-reward-summary-row">
          {q.rewards.xp ? <span>{q.rewards.xp} XP</span> : null}
          {q.rewards.money ? <Money value={q.rewards.money} /> : null}
        </div>
        {fixedItems.length > 0 && (
          <div className="quest-reward-list" aria-label="Fixed quest rewards">
            {fixedItems.map((itemId) => ITEM_TEMPLATES[itemId] && (
              <QuestRewardItem
                key={`fixed-${itemId}`}
                item={ITEM_TEMPLATES[itemId]}
                player={player}
                fixed
                tooltipBoundary={panelRef}
              />
            ))}
          </div>
        )}
        {chooseOne.length > 0 && (
          <div className="choose-one" role="radiogroup" aria-label="Choose one quest reward">
            <div className="quest-section choose-one-heading">Choose one</div>
            <p className="reward-selection-help">Inspect with hover, focus, or Info. Select only when you are ready.</p>
            <div className="quest-reward-list">
              {chooseOne.map((itemId, index) => ITEM_TEMPLATES[itemId] && (
                <QuestRewardItem
                  key={`choice-${itemId}`}
                  item={ITEM_TEMPLATES[itemId]}
                  player={player}
                  selected={chosen === itemId}
                  selectable={selectable}
                  onSelect={selectReward}
                  onNavigate={moveRewardFocus}
                  rewardGroup={rewardGroup}
                  rewardIndex={index}
                  rewardCount={chooseOne.length}
                  fixed={!selectable}
                  tooltipBoundary={panelRef}
                />
              ))}
            </div>
          </div>
        )}

        <div className="quest-detail-actions">
          {phase === 'available' && (
            <GameButton onClick={() => { game?.acceptQuest(detail.qid); setDetail(null); setChosen(null) }}>
              Accept
            </GameButton>
          )}
          {phase === 'locked' && (
            <GameButton disabled>Requires level {q.level - 1}+</GameButton>
          )}
          {phase === 'complete' && (
            <GameButton
              className="primary-action"
              disabled={!canComplete}
              onClick={() => {
                if (!canComplete) return
                game?.turnInQuest(detail.qid, chooseOne.length ? chosen : undefined)
                setDetail(null)
                setChosen(null)
              }}
            >
              Complete
            </GameButton>
          )}
          <GameButton className="secondary-action" onClick={() => { setDetail(null); setChosen(null) }}>
            Back
          </GameButton>
        </div>
      </div>
    )
  }

  return (
    <Panel
      title={dialog.name}
      titleId={titleId}
      ref={panelRef}
      className="dialog-window interaction-surface"
      variant="rail"
      role="dialog"
      aria-labelledby={titleId}
      aria-describedby={`${titleId}-context`}
      onKeyDown={keepFocusInSurface}
      onClose={close}
    >
      <div className="dialog-context" id={`${titleId}-context`}>
        <div className="dialog-unit-identity">
          <span className="dialog-unit-mark" aria-hidden="true">✦</span>
          <span>
            <strong>{dialog.name}</strong>
            <small>Dawnshire Abbey · conversation</small>
          </span>
        </div>
        <p className="dialog-greeting">“{dialog.greeting}”</p>
      </div>
      {!detail ? (
        <div className="dialog-offer-list" aria-label="Quest offers">
          <div className="quest-section">Quests</div>
          {(dialog.offers || []).map((offer) => {
            const q = QUESTS[offer.qid]
            if (!q) return null
            return (
              <button
                type="button"
                key={offer.qid}
                className={`dialog-offer ${offer.phase === 'locked' ? 'locked' : ''}`}
                aria-label={`${q.name}, level ${q.level}, ${phaseLabel(offer.phase)}`}
                onClick={() => { setDetail(offer); setChosen(null) }}
              >
                <span className={`offer-mark ${offer.phase}`} aria-hidden="true">
                  {offer.phase === 'complete' ? '?' : offer.phase === 'locked' ? '·' : '!'}
                </span>
                <span className="offer-copy">
                  <strong className="offer-name">{q.name}</strong>
                  <span className="offer-meta">Level {q.level} · {phaseLabel(offer.phase)}</span>
                </span>
                <span className="offer-chevron" aria-hidden="true">›</span>
              </button>
            )
          })}
          {(!dialog.offers || dialog.offers.length === 0) && (
            <div className="dialog-none">No tasks for you right now.</div>
          )}
        </div>
      ) : renderDetail()}
    </Panel>
  )
}
