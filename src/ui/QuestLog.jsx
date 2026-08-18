import { useEffect, useId, useState } from 'react'
import { useStore } from '../state/store.js'
import { QUESTS, isQuestComplete } from '../game/data/quests.js'
import { ITEM_TEMPLATES } from '../game/data/items.js'
import { Panel, StatusBadge } from './primitives.jsx'
import QuestRewardItem from './QuestRewardItem.jsx'

const TABS = [
  ['active', 'Active'],
  ['ready', 'Ready'],
  ['completed', 'Completed'],
]

function groupQuests(quests) {
  const groups = { active: [], ready: [], completed: [] }
  for (const [qid, state] of Object.entries(quests || {})) {
    const quest = QUESTS[qid]
    if (!quest) continue
    if (state.status === 'completed') groups.completed.push([qid, state, quest])
    else if (isQuestComplete(state, quest)) groups.ready.push([qid, state, quest])
    else groups.active.push([qid, state, quest])
  }
  return groups
}

function ObjectiveList({ quest, state }) {
  return (
    <ul className="quest-objectives quest-log-objectives">
      {quest.objectives.map((objective, index) => {
        const current = Math.min(state?.progress?.[index] || 0, objective.count)
        const done = current >= objective.count
        return (
          <li key={`${quest.id}-log-objective-${index}`} className={done ? 'obj-done' : 'obj-open'}>
            <span className="objective-state" aria-hidden="true">{done ? '✓' : '○'}</span>
            <span>{objective.label}</span>
            <span className="objective-count">{current}/{objective.count}</span>
          </li>
        )
      })}
    </ul>
  )
}

function RewardList({ quest, player }) {
  const ids = [...(quest.rewards.items || []), ...(quest.rewards.chooseOne || [])]
  if (!ids.length) return <div className="quest-log-no-rewards">No item rewards</div>
  return (
    <div className="quest-reward-list quest-log-rewards" aria-label="Quest item rewards">
      {ids.map((itemId) => ITEM_TEMPLATES[itemId] && (
        <QuestRewardItem
          key={itemId}
          item={ITEM_TEMPLATES[itemId]}
          player={player}
          fixed
        />
      ))}
    </div>
  )
}

export default function QuestLog() {
  const open = useStore((s) => s.windows.quests)
  const quests = useStore((s) => s.quests) || {}
  const player = useStore((s) => s.player)
  const closeWindow = useStore((s) => s.closeWindow)
  const [tab, setTab] = useState('active')
  const [selectedQid, setSelectedQid] = useState(null)
  const titleId = useId().replace(/:/g, '')
  const groups = groupQuests(quests)

  useEffect(() => {
    if (!open) {
      setSelectedQid(null)
      return
    }
    setSelectedQid(null)
  }, [open])

  if (!open) return null
  const entries = groups[tab]
  const selected = entries.find(([qid]) => qid === selectedQid) || entries[0]
  const selectedQuest = selected?.[2]
  const selectedState = selected?.[1]

  return (
    <Panel
      title="Quest Journal"
      titleId={titleId}
      className="quest-log"
      role="dialog"
      aria-labelledby={titleId}
      onClose={() => closeWindow('quests')}
    >
      <div className="quest-log-tabs" role="tablist" aria-label="Quest journal filters">
        {TABS.map(([id, label]) => (
          <button
            type="button"
            role="tab"
            key={id}
            aria-selected={tab === id}
            aria-controls={`${titleId}-${id}`}
            className={tab === id ? 'active' : ''}
            onClick={() => { setTab(id); setSelectedQid(null) }}
          >
            {label} <span>{groups[id].length}</span>
          </button>
        ))}
      </div>
      <div className="quest-log-content">
        <div id={`${titleId}-${tab}`} className="quest-log-list" role="tabpanel" aria-label={`${tab} quests`}>
          <div className="quest-log-section-label">{TABS.find(([id]) => id === tab)?.[1]}</div>
          {entries.length === 0 && (
            <div className="dialog-none">
              {tab === 'active' ? 'No active quests.' : tab === 'ready' ? 'No quests are ready to turn in.' : 'No completed quests yet.'}
            </div>
          )}
          {entries.map(([qid, , quest]) => {
            const ready = tab === 'ready'
            return (
              <button
                type="button"
                key={qid}
                className={`quest-log-entry ${qid === selected?.[0] ? 'selected' : ''} ${ready ? 'ready' : ''} ${tab === 'completed' ? 'completed' : ''}`}
                onClick={() => setSelectedQid(qid)}
                aria-label={`${quest.name}, level ${quest.level}${ready ? ', ready to turn in' : ''}`}
              >
                <span className="quest-log-entry-mark" aria-hidden="true">{tab === 'completed' ? '✓' : ready ? '?' : '!'}</span>
                <span className="quest-log-entry-copy">
                  <strong>{quest.name}</strong>
                  <span>Level {quest.level}</span>
                </span>
                <span className="quest-log-entry-chevron" aria-hidden="true">›</span>
              </button>
            )
          })}
        </div>
        <div className="quest-log-detail" aria-live="polite">
          {selectedQuest ? (
            <>
              <div className="quest-log-detail-heading">
                <div>
                  <div className="quest-detail-name">{selectedQuest.name}</div>
                  <div className="quest-detail-level">Level {selectedQuest.level} · {selectedQuest.giver}</div>
                </div>
                <StatusBadge tone={tab === 'ready' ? 'ready' : tab === 'completed' ? 'neutral' : 'available'}>
                  {tab === 'ready' ? 'Ready' : tab === 'completed' ? 'Completed' : 'Active'}
                </StatusBadge>
              </div>
              <p className="quest-text">{selectedQuest.text}</p>
              <div className="quest-section">Objectives</div>
              <ObjectiveList quest={selectedQuest} state={selectedState} />
              <div className="quest-section">Rewards</div>
              <div className="quest-reward-summary-row">
                {selectedQuest.rewards.xp ? <span>{selectedQuest.rewards.xp} XP</span> : null}
                {selectedQuest.rewards.money ? <span>{selectedQuest.rewards.money} copper</span> : null}
              </div>
              <RewardList quest={selectedQuest} player={player} />
            </>
          ) : (
            <div className="quest-log-empty-detail">Select a quest to inspect its journal entry.</div>
          )}
        </div>
      </div>
    </Panel>
  )
}
