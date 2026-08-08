import { useId, useRef, useState } from 'react'
import ItemTooltip from './ItemTooltip.jsx'
import { equippedForItem, itemIcon, normalizeEquipmentSlot, rarityColor, slotName, statLines } from './util.js'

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
  const tooltipId = `quest-reward-${useId().replace(/:/g, '')}`
  const [inspecting, setInspecting] = useState(false)
  const [pinned, setPinned] = useState(false)
  if (!item) return null

  const equipped = equippedForItem(player, item)
  const displaySlot = slotName(normalizeEquipmentSlot(item.slot, item)) || 'Non-equipment'
  const summary = statLines(item).slice(0, 2).join(' · ') || 'No combat stats'
  const select = () => selectable && onSelect?.(item.id)
  const navigate = (direction) => {
    if (!rewardGroup || typeof document === 'undefined') return
    const cards = [...document.querySelectorAll(`[data-reward-option="${rewardGroup}"]`)]
    const next = (rewardIndex + direction + cards.length) % cards.length
    cards[next]?.focus()
    onNavigate?.(next)
  }

  return (
    <article
      ref={cardRef}
      className={`quest-reward-card${selected ? ' selected' : ''}${fixed ? ' fixed' : ''}`}
      style={{ '--reward-color': rarityColor(item) }}
      role={selectable ? 'radio' : 'group'}
      aria-checked={selectable ? selected : undefined}
      aria-label={`${item.name}, ${displaySlot}${selectable ? (selected ? ', selected' : ', not selected') : ''}`}
      aria-describedby={inspecting ? tooltipId : undefined}
      tabIndex={0}
      data-reward-option={selectable ? rewardGroup : undefined}
      onClick={select}
      onPointerEnter={(event) => event.pointerType !== 'touch' && setInspecting(true)}
      onPointerLeave={() => !pinned && setInspecting(false)}
      onFocus={() => setInspecting(true)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget) && !pinned) setInspecting(false)
      }}
      onKeyDown={(event) => {
        if (event.target !== event.currentTarget) return
        if (selectable && (event.key === 'Enter' || event.key === ' ')) {
          event.preventDefault()
          select()
        } else if (selectable && (event.key === 'ArrowRight' || event.key === 'ArrowDown')) {
          event.preventDefault()
          navigate(1)
        } else if (selectable && (event.key === 'ArrowLeft' || event.key === 'ArrowUp')) {
          event.preventDefault()
          navigate(-1)
        }
      }}
    >
      <span className="quest-reward-icon" aria-hidden="true">{itemIcon(item)}</span>
      <span className="quest-reward-copy">
        <strong style={{ color: rarityColor(item) }}>{item.name}</strong>
        <span className="quest-reward-meta">{displaySlot} · ilvl {item.ilvl}</span>
        <span className="quest-reward-summary">{summary}</span>
      </span>
      {selected && <span className="reward-selected-label">Selected</span>}
      <span className="quest-reward-actions">
        <button
          type="button"
          className="reward-info-button"
          onClick={(event) => {
            event.stopPropagation()
            setPinned((open) => !open)
            setInspecting(true)
          }}
          aria-expanded={pinned}
        >Info</button>
        {selectable && <button
          type="button"
          className="reward-select-button"
          onClick={(event) => { event.stopPropagation(); select() }}
          aria-pressed={selected}
        >{selected ? 'Selected' : 'Select'}</button>}
      </span>
      {inspecting && <ItemTooltip
        item={item}
        anchor={cardRef}
        boundary={tooltipBoundary}
        id={tooltipId}
        questReward={{ equipped, fixed: !selectable, player }}
      />}
      <span className="sr-only">{selectable ? `${rewardIndex + 1} of ${rewardCount}. Click, Enter, or Space selects.` : 'Fixed quest reward.'}</span>
    </article>
  )
}
