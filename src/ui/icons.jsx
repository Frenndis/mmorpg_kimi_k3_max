// Small inline chrome marks. These are deliberately local SVGs so the UI does
// not grow an icon/font dependency or change the procedural-art contract.
function ChromeIcon({ children, label, className = '' }) {
  return (
    <svg className={`chrome-icon ${className}`} viewBox="0 0 20 20" aria-hidden={label ? undefined : 'true'} role={label ? 'img' : undefined}>
      {label && <title>{label}</title>}
      {children}
    </svg>
  )
}

export function CloseIcon({ label = 'Close' }) {
  return (
    <ChromeIcon label={label}>
      <path d="M5 5l10 10M15 5L5 15" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </ChromeIcon>
  )
}

export function LockOnIcon({ label = 'Lock on' }) {
  return (
    <ChromeIcon label={label}>
      <circle cx="10" cy="10" r="5.2" fill="none" stroke="currentColor" strokeWidth="1.4" />
      <circle cx="10" cy="10" r="1.6" fill="currentColor" />
      <path d="M10 1.8v3M10 15.2v3M1.8 10h3M15.2 10h3" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
    </ChromeIcon>
  )
}

export function InfoIcon({ label = 'Info' }) {
  return (
    <ChromeIcon label={label}>
      <circle cx="10" cy="10" r="7" fill="none" stroke="currentColor" strokeWidth="1.4" />
      <path d="M10 9v5M10 6.2v.2" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </ChromeIcon>
  )
}

export function BackIcon({ label = 'Back' }) {
  return (
    <ChromeIcon label={label}>
      <path d="M14.5 4.5L9 10l5.5 5.5M9.5 10H17" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </ChromeIcon>
  )
}

export function CharacterIcon({ label = 'Character' }) {
  return <ChromeIcon label={label}><circle cx="10" cy="6" r="3" fill="none" stroke="currentColor" strokeWidth="1.5" /><path d="M4 17c.8-3 2.7-4.5 6-4.5s5.2 1.5 6 4.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" /></ChromeIcon>
}

export function TalentIcon({ label = 'Talents' }) {
  return <ChromeIcon label={label}><path d="M10 2.5l2 4 4.5.7-3.2 3.1.8 4.5-4.1-2.1-4.1 2.1.8-4.5-3.2-3.1L8 6.5z" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" /></ChromeIcon>
}

export function QuestIcon({ label = 'Quests' }) {
  return <ChromeIcon label={label}><path d="M4 3.5h12v13H4zM7 7h6M7 10h6M7 13h4" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" /></ChromeIcon>
}

export function BagIcon({ label = 'Bags' }) {
  return <ChromeIcon label={label}><path d="M5 6.5h10l1 10H4zM7 6.5V5a3 3 0 016 0v1.5" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" /></ChromeIcon>
}

export function MapIcon({ label = 'Map' }) {
  return <ChromeIcon label={label}><path d="M3 4l4-1.5 6 2L17 3v13l-4 1.5-6-2L3 17zM7 2.5v13M13 4.5v13" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" /></ChromeIcon>
}

export function HelpIcon({ label = 'Help' }) {
  return <ChromeIcon label={label}><circle cx="10" cy="10" r="7" fill="none" stroke="currentColor" strokeWidth="1.4" /><path d="M7.8 7.5a2.4 2.4 0 114.1 1.7c-.9.8-1.9 1.1-1.9 2.4M10 14.8v.2" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" /></ChromeIcon>
}
