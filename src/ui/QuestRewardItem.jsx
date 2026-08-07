import { useEffect, useId, useRef, useState } from 'react'
import ItemTooltip from './ItemTooltip.jsx'
import { equippedForItem, itemIcon, normalizeEquipmentSlot, rarityColor, slotName, statDeltaLines, statLines } from './util.js'

function RewardFacts({ item, equipped, inline = false }) {
  const lines = statLines(item)
  const deltaLines = statDeltaLines(item, equipped)
  const displaySlot = item ? slotName(normalizeEquipmentSlot(item.slot, item)) : null
  return (
    <div className={inline ? 'reward-inline-facts' : 'reward-card-facts'}>
      {inline && <div className="reward-inline-heading">{item.name}</div>}
      {inline && <div className="reward-inline-sub">{displaySlot || 'Non-equipment'} · inspect before selecting</div>}
      {lines.map((line) => <div key={line} className="reward-fact-line">{line}</div>)}
      <div className="reward-comparison-label">Compared with {displaySlot || 'this slot'}</div>
      <div className="reward-equipped">{equipped ? `Equipped: ${equipped.name}` : 'Empty slot'}</div>
      {deltaLines.length > 0 ? deltaLines.map((line) => (
        <div key={line.key} className={`reward-delta ${line.positive ? 'positive' : 'negative'}`}>
          {line.label}: {line.amount}
        </div>
      )) : <div className="reward-equipped">No stat change</div>}
    </div>
  )
}

export default function QuestRewardItem({
  item,
  player,
  selected = false,
  selectable = false,
  onSelect,
  onNavigate,
  rewardGroup,
  rewardIndex = 0,
  rewardCount = 1,
  fixed = false,
  tooltipBoundary,
}) {
  const cardRef = useRef(null)
  const generatedId = useId().replace(/:/g, '')
  const [inspecting, setInspecting] = useState(false)
  const [pinned, setPinned] = useState(false)
  const tooltipId = `quest-reward-tooltip-${generatedId}`
  const equipped = equippedForItem(player, item)
  const displaySlot = item ? slotName(normalizeEquipmentSlot(item.slot, item)) : null
  useEffect(() => {
    const closeOtherPreview = (event) => {
      if (event.detail !== generatedId) {
        setInspecting(false)
        setPinned(false)
      }
    }
    window.addEventListener('quest-reward-preview', closeOtherPreview)
    return () => window.removeEventListener('quest-reward-preview', closeOtherPreview)
  }, [generatedId])

  if (!item) return null

  const focusPreview = () => {
    window.dispatchEvent(new CustomEvent('quest-reward-preview', { detail: generatedId }))
    setInspecting(true)
  }
  const clearPreview = () => {
    if (!pinned && !cardRef.current?.matches(':focus-within')) setInspecting(false)
  }
  const navigate = (direction) => {
    if (!rewardGroup || typeof document === 'undefined') return
    const cards = [...document.querySelectorAll(`[data-reward-option="${rewardGroup}"]`)]
    if (!cards.length) return
    const next = (rewardIndex + direction + cards.length) % cards.length
    cards[next]?.focus()
    onNavigate?.(next)
  }

  return (
    <article
      ref={cardRef}
      className={`quest-reward-card ${selected ? 'selected' : ''} ${fixed ? 'fixed' : ''}`}
      style={{ '--reward-color': rarityColor(item) }}
      role={selectable ? 'radio' : 'group'}
      aria-checked={selectable ? selected : undefined}
      aria-label={`${item.name}, ${displaySlot || 'non-equipment'}${selectable ? (selected ? ', selected' : ', not selected') : ''}`}
      aria-describedby={inspecting ? (pinned ? `${tooltipId}-inline` : tooltipId) : undefined}
      tabIndex={0}
      data-reward-option={selectable ? rewardGroup : undefined}
      onPointerEnter={(event) => event.pointerType !== 'touch' && focusPreview()}
      onPointerLeave={clearPreview}
      onFocus={focusPreview}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) clearPreview()
      }}
      onKeyDown={(event) => {
        if (event.target !== event.currentTarget) return
        if (selectable && (event.key === 'Enter' || event.key === ' ')) {
          event.preventDefault()
          onSelect?.(item.id)
        } else if (selectable && (event.key === 'ArrowRight' || event.key === 'ArrowDown')) {
          event.preventDefault()
          navigate(1)
        } else if (selectable && (event.key === 'ArrowLeft' || event.key === 'ArrowUp')) {
          event.preventDefault()
          navigate(-1)
        }
      }}
    >
      <div className="quest-reward-main">
        <span className="quest-reward-icon" aria-hidden="true">{itemIcon(item)}</span>
        <span className="quest-reward-copy">
          <strong style={{ color: rarityColor(item) }}>{item.name}</strong>
          <span className="quest-reward-meta">
            {displaySlot || 'Non-equipment'} · ilvl {item.ilvl}
          </span>
          <span className="quest-reward-summary">{statLines(item).join(' · ') || 'No combat stats'}</span>
        </span>
        {selected && <span className="reward-selected-label">Selected</span>}
      </div>
      <div className="quest-reward-actions">
        <button
          type="button"
          className="reward-info-button"
          onClick={(event) => {
            event.stopPropagation()
            focusPreview()
            setPinned((open) => !open)
          }}
          aria-expanded={pinned}
          aria-controls={`${tooltipId}-inline`}
        >
          Info
        </button>
        {selectable && (
          <button
            type="button"
            className="reward-select-button"
            onClick={(event) => {
              event.stopPropagation()
              onSelect?.(item.id)
            }}
            aria-pressed={selected}
          >
            {selected ? 'Selected' : 'Select'}
          </button>
        )}
      </div>
      {pinned && (
        <div id={`${tooltipId}-inline`} className="reward-inline-inspection">
          <div className="reward-inline-rarity" style={{ color: rarityColor(item) }}>
            {item.name} · {item.rarity}
          </div>
          <RewardFacts item={item} equipped={equipped} inline />
        </div>
      )}
      {inspecting && !pinned && (
        <ItemTooltip
          item={item}
          anchor={cardRef}
          boundary={tooltipBoundary}
          id={tooltipId}
          questReward={{ equipped, fixed: !selectable, player }}
        />
      )}
      <span className="sr-only">{selectable ? 'Enter or Space selects this reward. Arrow keys move between options.' : 'Quest reward. Press Info to inspect.'}</span>
      <span className="sr-only">{selectable ? `${rewardIndex + 1} of ${rewardCount}` : ''}</span>
    </article>
  )
}
