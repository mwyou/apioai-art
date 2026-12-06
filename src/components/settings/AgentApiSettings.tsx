import type { AgentApiConfig, ApiProfile } from '../../types'
import { splitModelList } from '../../lib/apiProfiles'
import { shouldUseApiProxy } from '../../lib/devProxy'
import { GALLERY_PROTOCOLS } from '../../lib/galleryChannels'
import { profileDisplayName, t as tr } from '../../lib/i18n'
import ModelIdInput from './ModelIdInput'
import Select from '../Select'

interface Props {
  api: AgentApiConfig
  profiles: ApiProfile[]
  update: (patch: Partial<AgentApiConfig>, save?: boolean) => void
}

const fieldClass = 'w-full rounded-xl border border-transparent bg-black/[0.04] px-3 py-2.5 text-sm text-gray-700 outline-none focus:border-blue-300 dark:bg-white/[0.06] dark:text-gray-200 dark:focus:border-blue-500/50'

export default function AgentApiSettings({ api, profiles, update }: Props) {
  const textConnection = { baseUrl: api.baseUrl, apiKey: api.apiKey, useProxy: false, protocol: 'openai' }
  const saved = profiles.find((item) => item.id === api.imageProfileId)
  const imageConnection = !api.imageProfileId ? textConnection : saved && saved.provider in GALLERY_PROTOCOLS
    ? { baseUrl: saved.baseUrl, apiKey: saved.apiKey, useProxy: saved.provider === 'openai' && shouldUseApiProxy(saved.apiProxy), protocol: saved.provider }
    : undefined
  const imageField = api.imageProfileId ? 'channelModel' : 'imageModel'
  const imageModel = api[imageField]
  const imageChannels = [
    ...(api.apiKey.trim() ? [{ value: '', label: tr('使用 Agent 接口') }] : []),
    ...profiles.filter((profile) => profile.apiKey.trim()).map((profile) => ({ value: profile.id, label: profileDisplayName(profile) })),
  ]
  return (
    <div className="space-y-6">
      <section aria-labelledby="agent-api-heading" className="space-y-4">
        <div>
          <h3 id="agent-api-heading" className="text-base font-semibold">Agent API</h3>
          <p className="mt-1 text-xs leading-5 text-gray-500 dark:text-gray-400">{tr('对话模型需支持 Chat Completions 工具调用。')}</p>
        </div>
        <label className="block">
          <span className="mb-1.5 block text-sm text-gray-600 dark:text-gray-300">Base URL</span>
          <input type="url" id="agent-base-url" placeholder="https://direct.apioai.com" autoComplete="off" spellCheck={false} className={fieldClass}
            value={api.baseUrl} onChange={(e) => update({ baseUrl: e.target.value })} onBlur={(e) => update({ baseUrl: e.target.value.trim() }, true)} />
        </label>
        <label className="block">
          <span className="mb-1.5 block text-sm text-gray-600 dark:text-gray-300">API Key</span>
          <input type="password" id="agent-api-key" autoComplete="off" spellCheck={false} className={fieldClass}
            value={api.apiKey} onChange={(e) => update({ apiKey: e.target.value })} onBlur={(e) => update({ apiKey: e.target.value.trim() }, true)} />
        </label>
        <ModelIdInput id="agent-text-model" label={tr('对话模型 ID')} value={api.textModel} textModelsOnly connection={textConnection}
          onChange={(textModel) => update({ textModel })} onCommit={(textModel) => update({ textModel }, true)} />
      </section>
      <section aria-labelledby="agent-images-heading" className="space-y-4 border-t border-black/[0.07] pt-5 dark:border-white/10">
        <h3 id="agent-images-heading" className="text-base font-semibold">{tr('对话生图')}</h3>
        <div>
          <span className="mb-1.5 block text-sm text-gray-600 dark:text-gray-300">{tr('生图渠道')}</span>
          <Select value={api.imageProfileId} ariaLabel={tr('生图渠道')} className={fieldClass} options={imageChannels}
            disabled={!imageChannels.length} placeholder={imageChannels.length ? tr('请选择 Agent 生图渠道') : tr('请先填写渠道的 API Key')}
            onChange={(id: string) => {
              const profile = profiles.find((p) => p.id === id)
              update({ imageProfileId: id, channelModel: splitModelList(profile?.model ?? '')[0] ?? '' }, true)
            }} />
        </div>
        <ModelIdInput key={api.imageProfileId} id="agent-image-model" label={tr('生图模型 ID')} value={imageModel} connection={imageConnection}
          onChange={(value) => update({ [imageField]: value })} onCommit={(value) => update({ [imageField]: value }, true)} />
        <p className="text-xs leading-5 text-gray-500 dark:text-gray-400">{api.imageProfileId
          ? tr('生图使用所选渠道保存的地址和密钥，模型选择仅对 Agent 生效。')
          : tr('生图使用上方的 Base URL 和 API Key。也可以选择已保存的生图渠道。')}</p>
      </section>
    </div>
  )
}
