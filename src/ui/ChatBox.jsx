import { useEffect, useRef, useState } from 'react'
import { useStore } from '../state/store.js'
import { getGame } from '../game/Game.js'
import { Keycap, SectionLabel } from './primitives.jsx'

export default function ChatBox() {
  const chat = useStore((s) => s.chat)
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  const listRef = useRef(null)
  const inputRef = useRef(null)

  // Auto-scroll to bottom on new messages.
  useEffect(() => {
    const el = listRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [chat])

  // Enter opens the input from anywhere (game keys ignore INPUT targets).
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Enter' && !open && !(e.target instanceof HTMLInputElement)) {
        e.preventDefault()
        setOpen(true)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])

  useEffect(() => {
    if (open) inputRef.current?.focus()
  }, [open])

  const submit = () => {
    const t = text.trim()
    if (t) getGame()?.sendChat(t)
    setText('')
    setOpen(false)
  }

  return (
    <div className="chat-box" aria-label="Realm chat">
      <div className="chat-header"><SectionLabel>Realm channel</SectionLabel><Keycap>Enter</Keycap></div>
      <div className="chat-list" ref={listRef}>
        {chat.map((m) => (
          <div key={m.id} className={`chat-line chat-${m.channel || 'sys'}`}>
            {m.from ? <span className="chat-from">{m.from}: </span> : null}
            {m.text}
          </div>
        ))}
      </div>
      {open && (
        <input
          ref={inputRef}
          className="chat-input"
          aria-label="Chat message"
          value={text}
          maxLength={120}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') submit()
            else if (e.key === 'Escape') { setText(''); setOpen(false) }
          }}
          onBlur={() => setOpen(false)}
        />
      )}
    </div>
  )
}
