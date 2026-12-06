import { t as tr } from '../lib/i18n'
import { useRef, useState } from 'react'
import { useStore } from '../store'
import { hasWindowControls } from '../lib/platform'
import BrandLabel from './BrandLabel'
import { useFavoriteCollectionTitle } from './FavoriteCollections'
import HelpModal from './HelpModal'
import WorkspaceSwitch from './WorkspaceSwitch'
import { usePopoverDismiss } from '../hooks/usePopoverDismiss'
import SearchBar from './SearchBar'
import { HelpCircleIcon, SearchIcon, SettingsIcon } from './icons'
import { TooltipButton } from './TooltipButton'

export default function Header({ agentOpen, onSwitchWorkspace }: { agentOpen: boolean; onSwitchWorkspace: (agent: boolean) => void }) {
  const language = useStore((s) => s.settings.uiLanguage)
  const setSettings = useStore((s) => s.setSettings)
  const setShowSettings = useStore((s) => s.setShowSettings)
  const filterFavorite = useStore((s) => s.filterFavorite)
  const collectionTitle = useFavoriteCollectionTitle()
  const [showHelp, setShowHelp] = useState(false)
  const [filtersOpen, setFiltersOpen] = useState(false)
  const filters = useRef<HTMLDivElement>(null)
  usePopoverDismiss(filtersOpen, [filters], () => setFiltersOpen(false))
  const buttonClass = 'inline-flex h-8 w-8 items-center justify-center rounded-lg text-gray-600 hover:bg-gray-100 dark:text-gray-400 dark:hover:bg-gray-900'

  return (
    <>
      <header data-no-drag-select data-tauri-drag-region={hasWindowControls ? 'deep' : undefined} className="gallery-header fixed inset-x-0 top-0 z-40 border-b border-gray-200 bg-white/95 backdrop-blur dark:border-white/[0.08] dark:bg-gray-950/95">
        <div className="gallery-toolbar">
          <div className="gallery-tools flex min-w-0 items-center gap-2 sm:gap-3">
            <div className="gallery-brand flex min-w-0 items-center gap-2">
              <img src={`${import.meta.env.BASE_URL}icons/apioai-64.png`} alt="" width={28} height={28} className="shrink-0 rounded-md" />
              <h1 className="truncate text-base font-bold text-gray-800 dark:text-gray-100">{(!agentOpen && collectionTitle) || (!agentOpen && filterFavorite ? tr('收藏夹') : <BrandLabel text="APIOAI-ART" />)}</h1>
            </div>
            {!agentOpen && <div ref={filters} className="gallery-filters min-w-0 flex-1" data-open={filtersOpen}>
              <button type="button" onClick={() => setFiltersOpen((open) => !open)} aria-expanded={filtersOpen}
                aria-label={tr('搜索与筛选')} data-tauri-drag-region="false" className={`gallery-filters-toggle ${buttonClass}`}>
                <SearchIcon className="h-4 w-4" />
              </button>
              <div className="gallery-filters-panel"><SearchBar /></div>
            </div>}
          </div>
          <WorkspaceSwitch agent={agentOpen} label={tr('工作区')} onChange={(agent) => {
            setFiltersOpen(false)
            onSwitchWorkspace(agent)
          }} />
          <div data-tauri-drag-region="false" className="gallery-actions ml-auto flex shrink-0 items-center">
            <TooltipButton tooltip={language === 'en' ? '切换到简体中文' : 'Switch to English'} className={`${buttonClass} text-sm font-semibold`} onClick={() => setSettings({ uiLanguage: language === 'en' ? 'zh-CN' : 'en' })}>
              <span lang={language === 'en' ? 'zh-CN' : 'en'}>{language === 'en' ? '中文' : 'EN'}</span>
            </TooltipButton>
            <TooltipButton tooltip={tr('画廊操作指南')} className={buttonClass} onClick={() => setShowHelp(true)}>
              <HelpCircleIcon className="h-5 w-5" />
            </TooltipButton>
            <TooltipButton tooltip={tr('设置')} className={buttonClass} onClick={() => setShowSettings(true, agentOpen ? 'agent' : 'api')}>
              <SettingsIcon className="h-5 w-5" />
            </TooltipButton>
          </div>
        </div>
      </header>
      <div aria-hidden="true" className="h-[var(--header-height)]" />
      {showHelp && <HelpModal isFavoriteCollectionOverview={filterFavorite && !collectionTitle} onClose={() => setShowHelp(false)} />}
    </>
  )
}
