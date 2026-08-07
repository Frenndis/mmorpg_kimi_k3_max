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
