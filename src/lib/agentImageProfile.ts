import type { ApiProfile, AppSettings } from '../types'
import { getApiProfileModelGroups, getCustomProviderDefinition, resolveApiProfileModel, splitModelList, DEFAULT_API_TIMEOUT } from './apiProfiles'

/** 空 ID 在选择器中表示 Agent 自己的连接，保存的渠道都有非空 ID。 */
export function getAgentImageProfile(settings: AppSettings, profileId = settings.agentApi.imageProfileId, model?: string): ApiProfile | undefined {
  const api = settings.agentApi
  if (!profileId) return {
    id: 'agent-api', name: 'Agent API', provider: 'openai',
    baseUrl: api.baseUrl, apiKey: api.apiKey, model: model ?? api.imageModel, timeout: DEFAULT_API_TIMEOUT,
    apiProxy: false, codexCli: false, streamImages: false, svgMode: 'native', transparentBackgroundMethod: 'api',
  }
  const saved = settings.profiles.find((item) => item.id === profileId)
  if (!saved) return undefined
  const selected = model ?? (api.imageProfileId === profileId ? api.channelModel : splitModelList(saved.model)[0] ?? '')
  return resolveApiProfileModel({ ...saved, model: selected }, undefined, getCustomProviderDefinition(settings, saved.provider))
}

export function getAgentModelGroups(settings: AppSettings) {
  const api = settings.agentApi
  const own = api.apiKey.trim() ? [{ profileId: '', name: 'Agent API', providerLabel: 'OpenAI', models: api.imageModel ? [api.imageModel] : [] }] : []
  const keyedProfiles = new Set(settings.profiles.filter((profile) => profile.apiKey.trim()).map((profile) => profile.id))
  const groups = getApiProfileModelGroups(settings, api.imageProfileId)
    .filter((group) => keyedProfiles.has(group.profileId))
  const selected = groups.find((item) => item.profileId === api.imageProfileId)
  if (selected && api.channelModel && !selected.models.includes(api.channelModel)) selected.models.push(api.channelModel)
  return selected ? [...groups, ...own] : [...own, ...groups]
}
