import { t as tr } from '../../lib/i18n'
import { COMPACT_SELECT_CLASS } from '../../lib/dropdown'
import type { AppSettings } from '../../types'
import Select from '../Select'
import FontSettingField from './FontSettingField'

interface AppearanceSettingsTabProps {
  draft: AppSettings
  commitSettings: (nextDraft: AppSettings) => void
}

export default function AppearanceSettingsTab({ draft, commitSettings }: AppearanceSettingsTabProps) {
  return (
    <div className="space-y-8">
      <div className="flex items-center justify-between gap-3">
        <span className="text-sm text-gray-600 dark:text-gray-300">语言 / Language</span>
        <div className="w-28 shrink-0">
          <Select
            ariaLabel="语言 / Language"
            value={draft.uiLanguage}
            onChange={(value) => commitSettings({ ...draft, uiLanguage: value === 'en' ? 'en' : 'zh-CN' })}
            options={[
              { value: 'zh-CN', label: '简体中文', lang: 'zh-CN' },
              { value: 'en', label: 'English', lang: 'en' },
            ]}
            className={COMPACT_SELECT_CLASS}
          />
        </div>
      </div>
      <section className="space-y-4">
        <h4 className="text-sm font-bold text-gray-800 dark:text-gray-100">{tr('颜色')}</h4>
        <div className="block">
          <div className="mb-1 flex items-center justify-between gap-3">
            <span className="block text-sm text-gray-600 dark:text-gray-300">{tr('颜色模式')}</span>
            <div className="w-28 shrink-0">
              <Select
                ariaLabel={tr('颜色模式')}
                value={draft.colorMode}
                onChange={(val) => commitSettings({ ...draft, colorMode: val as AppSettings['colorMode'] })}
                options={[
                  { label: tr('跟随系统'), value: 'system' },
                  { label: tr('浅色'), value: 'light' },
                  { label: tr('深色'), value: 'dark' },
                ]}
                className={COMPACT_SELECT_CLASS}
              />
            </div>
          </div>
          <div data-selectable-text className="text-xs text-gray-500 dark:text-gray-500">
            {tr('选择“跟随系统”时，随系统的浅色或深色设置自动切换。')}
          </div>
        </div>
      </section>
      <section className="space-y-4">
        <h4 className="text-sm font-bold text-gray-800 dark:text-gray-100">{tr('字体')}</h4>
        <FontSettingField
          slot="ui"
          label={tr('界面字体')}
          description={tr('内置字体为 HarmonyOS Sans SC；选择“系统字体”时使用系统默认的字体。')}
          mode={draft.uiFont}
          name={draft.uiFontName}
          onChange={(mode, name) => commitSettings({ ...draft, uiFont: mode, uiFontName: name })}
        />
        <FontSettingField
          slot="mono"
          label={tr('代码字体')}
          description={tr('内置字体为 Maple Mono NF CN，用于代码块。')}
          mode={draft.monoFont}
          name={draft.monoFontName}
          onChange={(mode, name) => commitSettings({ ...draft, monoFont: mode, monoFontName: name })}
        />
      </section>
    </div>
  )
}
