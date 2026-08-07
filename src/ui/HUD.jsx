import PlayerFrame from './PlayerFrame.jsx'
import PetFrame from './PetFrame.jsx'
import TargetFrame from './TargetFrame.jsx'
import XpBar from './XpBar.jsx'
import ActionBar from './ActionBar.jsx'
import CastBar from './CastBar.jsx'
import ChatBox from './ChatBox.jsx'
import MenuBar from './MenuBar.jsx'
import ZoneBanner from './ZoneBanner.jsx'
import Toasts from './Toasts.jsx'
import Nameplates from './Nameplates.jsx'
import LootWindow from './LootWindow.jsx'
import VendorWindow from './VendorWindow.jsx'
import DialogWindow from './DialogWindow.jsx'
import QuestLog from './QuestLog.jsx'
import Bags from './Bags.jsx'
import CharacterWindow from './CharacterWindow.jsx'
import TalentsWindow from './TalentsWindow.jsx'
import DeathOverlay from './DeathOverlay.jsx'
import HelpWindow from './HelpWindow.jsx'
import QuestTracker from './QuestTracker.jsx'
import WorldMap from './WorldMap.jsx'
import QuestPing from './QuestPing.jsx'
import Minimap from './Minimap.jsx'

export default function HUD() {
  return (
    <>
      {/* z-5: nameplates sit under the HUD chrome */}
      <Nameplates />
      {/* z-10: HUD root is click-through; interactive children re-enable events */}
      <div className="hud">
        <div className="hud-safe-shell">
          <div className="hud-top-left">
            <div className="pf-stack">
              <PlayerFrame />
              <PetFrame />
            </div>
            <TargetFrame />
          </div>
          <ChatBox />
          <div className="hud-bottom-center">
            <CastBar />
            <XpBar />
            <ActionBar />
          </div>
          <MenuBar />
          <Minimap />
          <QuestTracker />
        </div>
      </div>
      {/* z-20: deterministic window groups. Lower priority groups yield via CSS. */}
      <div className="window-layer">
        <div className="window-group window-group-primary" data-window-group="primary">
          <LootWindow />
        </div>
        <div className="window-group window-group-interaction" data-window-group="interaction">
          <VendorWindow />
          <DialogWindow />
        </div>
        <div className="window-group window-group-full-screen" data-window-group="full-screen">
          <WorldMap />
        </div>
        <div className="window-group window-group-sidecar" data-window-group="sidecar">
          <QuestLog />
          <Bags />
          <CharacterWindow />
          <TalentsWindow />
          <HelpWindow />
        </div>
      </div>
      {/* z-30: transient notifications never claim a window safe area. */}
      <div className="transient-layer" data-window-group="transient">
        <ZoneBanner />
        <Toasts />
        <QuestPing />
      </div>
      {/* z-40: death */}
      <DeathOverlay />
    </>
  )
}
