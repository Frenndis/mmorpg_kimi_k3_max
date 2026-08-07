// Full atlas opened with M. The center chart is geographically exact; the
// surrounding UI borrows the information hierarchy of MMO world maps without
// hiding Emberfall's own illustrated, procedural identity.

import { useEffect, useRef, useState } from 'react'
import { useStore } from '../state/store.js'
import { getGame } from '../game/Game.js'
import { worldMapCanvas, worldToMapPx, MAP } from './mapTerrain.js'
import { NPCS } from '../game/data/quests.js'
import { CLASSES } from '../game/data/classes.js'

const EMPTY_META = { x: 0, z: 0, markers: [], objectives: [] }

function dedupeObjectives(markers) {
  const seen = new Set()
  const rows = []
  for (const marker of markers) {
    const key = `${marker.n}:${marker.label}:${marker.turnIn ? 'turn' : 'objective'}`
    if (seen.has(key)) continue
    seen.add(key)
    rows.push(marker)
  }
  return rows
}

function diamond(ctx, x, y, radius, fill, stroke = '#2b2117', lineWidth = 1) {
  ctx.beginPath()
  ctx.moveTo(x, y - radius)
  ctx.lineTo(x + radius, y)
  ctx.lineTo(x, y + radius)
  ctx.lineTo(x - radius, y)
  ctx.closePath()
  ctx.fillStyle = fill
  ctx.fill()
  ctx.strokeStyle = stroke
  ctx.lineWidth = lineWidth
  ctx.stroke()
}

export default function WorldMap() {
  const open = useStore((s) => s.windows.map)
  const zoneName = useStore((s) => s.zoneName)
  const playerLevel = useStore((s) => s.player?.level || 1)
  const canvasRef = useRef(null)
  const liveRef = useRef({ markers: [] })
  const [meta, setMeta] = useState(EMPTY_META)

  useEffect(() => {
    if (!open) return
    const base = worldMapCanvas()
    let raf
    let lastRefresh = -Infinity

    const draw = (ts) => {
      raf = requestAnimationFrame(draw)
      const canvas = canvasRef.current
      const game = getGame()
      if (!canvas || !game?.player) return
      const ctx = canvas.getContext('2d')
      ctx.drawImage(base, 0, 0)
      // The expanded chart is tall. Keep live symbols at a stable visual size
      // after the natural-resolution canvas is fitted into the atlas panel.
      const renderedHeight = canvas.getBoundingClientRect().height
      const inkScale = Math.max(1, Math.min(2.4, canvas.height / (renderedHeight || canvas.height)))
      const atlasPoint = (worldX, worldZ, pad = 0) => {
        const [mapX, mapY] = worldToMapPx(worldX, worldZ)
        return [
          Math.max(pad, Math.min(canvas.width - pad, mapX)),
          Math.max(pad, Math.min(canvas.height - pad, mapY)),
        ]
      }

      if (ts - lastRefresh > 600) {
        lastRefresh = ts
        const markers = game.getQuestMarkers()
        liveRef.current.markers = markers
        setMeta({
          x: Math.round(game.player.pos.x),
          z: Math.round(game.player.pos.z),
          markers,
          objectives: dedupeObjectives(markers),
        })
      }

      // NPC waypoints: compact amber diamonds instead of a field of identical
      // dots, keeping the settlement symbols and quest markers dominant.
      for (const npc of Object.values(NPCS)) {
        const [x, y] = worldToMapPx(npc.pos[0], npc.pos[2])
        diamond(ctx, x, y, 2.7 * inkScale, '#e9bd55', '#2b2117', inkScale)
      }

      // Other players retain their class identity.
      for (const remote of game.remotePlayers.values()) {
        const [x, y] = atlasPoint(remote.pos.x, remote.pos.z, 4 * inkScale)
        ctx.save()
        ctx.shadowColor = CLASSES[remote.cls]?.color || '#fff'
        ctx.shadowBlur = 5 * inkScale
        ctx.fillStyle = CLASSES[remote.cls]?.color || '#fff'
        ctx.beginPath(); ctx.arc(x, y, 3.3 * inkScale, 0, Math.PI * 2); ctx.fill()
        ctx.strokeStyle = '#20170f'; ctx.lineWidth = 1.2 * inkScale; ctx.stroke()
        ctx.restore()
      }

      // Active objectives pulse softly but remain readable against green,
      // stone, water and Emberwild palettes.
      const pulse = 1 + Math.sin(ts / 340) * 0.12
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      for (const marker of liveRef.current.markers) {
        const radius = (marker.turnIn ? 7 : 6.2) * pulse * inkScale
        const [x, y] = atlasPoint(marker.x, marker.z, radius + inkScale)
        ctx.save()
        ctx.shadowColor = 'rgba(255,202,63,0.9)'
        ctx.shadowBlur = 7 * inkScale
        ctx.beginPath(); ctx.arc(x, y, radius, 0, Math.PI * 2)
        ctx.fillStyle = marker.turnIn ? '#ffe07a' : '#f2b93f'
        ctx.fill()
        ctx.shadowBlur = 0
        ctx.strokeStyle = '#4b3212'; ctx.lineWidth = 1.4 * inkScale; ctx.stroke()
        ctx.fillStyle = '#35230e'
        ctx.font = `bold ${(marker.turnIn ? 10 : 9) * inkScale}px Georgia, serif`
        ctx.fillText(marker.turnIn ? '?' : String(marker.n), x, y + 0.3)
        ctx.restore()
      }

      // Player arrow: white enamel with a cool center, deliberately distinct
      // from every gold quest/NPC symbol.
      const player = game.player
      const [px, py] = atlasPoint(player.pos.x, player.pos.z, 10 * inkScale)
      ctx.save()
      ctx.translate(px, py)
      ctx.rotate(Math.PI - player.group.rotation.y)
      ctx.shadowColor = 'rgba(98,219,232,0.95)'
      ctx.shadowBlur = 6 * inkScale
      ctx.fillStyle = '#f4fbf5'
      ctx.strokeStyle = '#203338'
      ctx.lineWidth = 1.4 * inkScale
      ctx.beginPath()
      ctx.moveTo(0, -9 * inkScale); ctx.lineTo(5.6 * inkScale, 6 * inkScale)
      ctx.lineTo(0, 3 * inkScale); ctx.lineTo(-5.6 * inkScale, 6 * inkScale)
      ctx.closePath(); ctx.fill(); ctx.stroke()
      ctx.fillStyle = '#70d3df'
      ctx.beginPath(); ctx.arc(0, inkScale, 1.6 * inkScale, 0, Math.PI * 2); ctx.fill()
      ctx.restore()
    }

    raf = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(raf)
  }, [open])

  if (!open) return null
  const close = () => useStore.getState().closeWindow('map')

  return (
    <div className="world-map-backdrop">
      <section className="world-map" role="dialog" aria-modal="true" aria-label="Atlas of Emberfall">
        <header className="world-map-header">
          <div className="world-map-seal" aria-hidden="true">E</div>
          <div className="world-map-heading">
            <span className="world-map-kicker">ROYAL CARTOGRAPHERS&apos; GUILD</span>
            <h2>Atlas of Emberfall</h2>
            <span>Dawnreach Plateau &amp; the northern Emberwild</span>
          </div>
          <div className="world-map-header-rule" />
          <button type="button" className="world-map-close" onClick={close} aria-label="Close map">✕</button>
        </header>

        <div className="world-map-layout">
          <aside className="world-map-sidebar world-map-sidebar-left">
            <section className="map-info-card map-location-card">
              <span className="map-section-label">CURRENT LOCATION</span>
              <strong>{zoneName || 'Emberfall'}</strong>
              <span>Level {playerLevel} adventurer</span>
              <div className="map-coordinates">{meta.x >= 0 ? 'E' : 'W'} {Math.abs(meta.x)} · {meta.z <= 0 ? 'N' : 'S'} {Math.abs(meta.z)}</div>
            </section>

            <section className="map-info-card map-objectives-card">
              <div className="map-card-heading">
                <span className="map-section-label">TRACKED OBJECTIVES</span>
                <b>{meta.objectives.length}</b>
              </div>
              {meta.objectives.length ? (
                <ol className="map-objective-list">
                  {meta.objectives.map((objective) => (
                    <li key={`${objective.n}-${objective.label}-${objective.turnIn ? 'turn' : 'go'}`}>
                      <span>{objective.turnIn ? '?' : objective.n}</span>
                      <div>
                        <strong>{objective.label}</strong>
                        <small>{objective.turnIn ? 'Ready to turn in' : 'Quest objective'}</small>
                      </div>
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="map-empty-state">No objectives are being tracked. Speak with a gold-marked NPC to begin a journey.</p>
              )}
            </section>
          </aside>

          <main className="world-map-chart" aria-label="Map of Dawnreach and Emberwild">
            <div className="world-map-paper">
              <canvas ref={canvasRef} width={MAP.W} height={MAP.H} className="world-map-canvas" />
              <div className="world-map-compass" aria-hidden="true">
                <span>N</span><i /><b>✦</b>
              </div>
              <div className="world-map-scale" aria-hidden="true"><i /> 50 yds</div>
            </div>
          </main>

          <aside className="world-map-sidebar world-map-sidebar-right">
            <section className="map-info-card">
              <span className="map-section-label">MAP KEY</span>
              <div className="map-legend-list">
                <span><i className="legend-you" />Your position</span>
                <span><i className="legend-npc" />Services &amp; allies</span>
                <span><i className="legend-quest">1</i>Quest objective</span>
                <span><i className="legend-turnin">?</i>Quest turn-in</span>
                <span><i className="legend-road" />Travel route</span>
                <span><i className="legend-water" />Waterway</span>
              </div>
            </section>

            <section className="map-info-card map-regions-card">
              <span className="map-section-label">REGION GUIDE</span>
              <div><i className="region-swatch" style={{ background: '#709648' }} /><span><strong>Dawnmeadow</strong><small>Levels 1–4 · Settled grassland</small></span></div>
              <div><i className="region-swatch" style={{ background: '#456f49' }} /><span><strong>Mistwood</strong><small>Levels 5–7 · Pine shelves</small></span></div>
              <div><i className="region-swatch" style={{ background: '#9a9144' }} /><span><strong>Amberstep Highlands</strong><small>Levels 7–10 · High terraces</small></span></div>
              <div><i className="region-swatch" style={{ background: '#415b48' }} /><span><strong>Gloamfen</strong><small>Levels 11–13 · Wet basin</small></span></div>
              <div><i className="region-swatch" style={{ background: '#9f6f3a' }} /><span><strong>Sunscar Expanse</strong><small>Levels 10–12 · Ochre ravines</small></span></div>
              <div><i className="region-swatch" style={{ background: '#777b6c' }} /><span><strong>Crownspire</strong><small>Levels 13–15 · Alpine crown</small></span></div>
              <div><i className="region-swatch region-descent" /><span><strong>The Descent</strong><small>Level 16 · Switchback pass</small></span></div>
              <div><i className="region-swatch region-emberwild" /><span><strong>The Emberwild</strong><small>Levels 16–20 · Hostile lowland</small></span></div>
            </section>

            <blockquote>“Every road begins above the falls. Few return by the same path.”</blockquote>
          </aside>
        </div>

        <footer className="world-map-footer">
          <span><kbd>M</kbd> Close atlas</span>
          <span>North is fixed · Terrain and quest markers update live</span>
        </footer>
      </section>
    </div>
  )
}
