import { useStore } from '../state/store.js'

export default function ZoneBanner() {
  const zoneName = useStore((s) => s.zoneName)
  const zoneToast = useStore((s) => s.zoneToast)
  if (!zoneName || !zoneToast) return null
  // Keyed by zoneToast so each zone change re-triggers the CSS animation.
  return (
    <div className="zone-banner" key={zoneToast}>
      {zoneName}
    </div>
  )
}
