import type { ApiProfile, AppSettings } from '../types'
import { normalizeBaseUrl } from './devProxy'
import { parseOptionalProfileParams } from './defaultApiUrl'
import { DEFAULT_SVG_MODE, readSvgMode } from './galleryChannels'
import {
  createDefaultOpenAIProfile,
  findEquivalentApiProfile,
  getApiProfileContentKey,
  mergeImportedSettings,
  normalizeModelList,
  normalizeSettings,
  normalizeReasoningEffort,
  normalizeStreamPartialImages,
} from './apiProfiles'
import { isPresetConfigOnlyEnabled, isPresetConfigParamsLocked, isPresetProfile } from './presetConfig'

const URL_SETTING_KEYS = ['settings', 'profileId', 'apiUrl', 'apiKey', 'codexCli', 'model', 'profileName', 'streamImages', 'streamPartialImages', 'transparentBackgroundMethod', 'svgModel', 'svgMode', 'svgDirectOutput', 'svgReasoningEffort', 'responseFormatB64Json', 'timeout']

function getProfileDedupKey(profile: ApiProfile) {
  return JSON.stringify([
    profile.provider,
    profile.baseUrl.trim().toLowerCase(),
    profile.apiKey.trim(),
    // URL 新建的配置尚未规整，按规整后的模型列表比较才能命中已保存的配置
    normalizeModelList(profile.model),
    profile.svgModel?.trim(),
    profile.svgMode ?? DEFAULT_SVG_MODE,
    Boolean(profile.svgSeparateConnection),
    profile.svgBaseUrl?.trim(),
    profile.svgApiKey?.trim(),
    profile.svgReasoningEffort,
    profile.responseFormatB64Json,
    profile.apiProxy,
    profile.timeout,
    profile.codexCli === true,
    profile.streamImages === true,
    profile.streamPartialImages ?? 0,
    profile.transparentBackgroundMethod,
  ])
}

function getUrlModelFields(input: Record<string, unknown>): Partial<Pick<ApiProfile, 'model' | 'selectedModel'>> {
  return typeof input.model === 'string' ? { model: input.model.trim() } : {}
}

function createUrlProfileId(usedIds: Set<string>) {
  let id = `openai-url-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`
  while (usedIds.has(id)) {
    id = `openai-url-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`
  }
  usedIds.add(id)
  return id
}

function pickUrlSettingsPayload(value: unknown): unknown | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const record = value as Record<string, unknown>
  return {
    customProviders: record.customProviders,
    profiles: record.profiles,
  }
}

export function getUrlSettingsPayload(searchParams: URLSearchParams): unknown | null {
  const raw = searchParams.get('settings')
  if (!raw) return null

  try {
    const parsed = JSON.parse(raw)
    if (parsed && typeof parsed === 'object' && 'settings' in parsed) {
      return pickUrlSettingsPayload((parsed as { settings?: unknown }).settings ?? null)
    }
    return pickUrlSettingsPayload(parsed)
  } catch {
    return null
  }
}

export function getExplicitUrlSettingsIds(searchParams: URLSearchParams) {
  const providerIds = new Set<string>()
  const profileIds = new Set<string>()
  const payload = getUrlSettingsPayload(searchParams)
  if (payload && typeof payload === 'object' && !Array.isArray(payload)) {
    const record = payload as Record<string, unknown>
    if (Array.isArray(record.customProviders)) {
      for (const item of record.customProviders) {
        if (!item || typeof item !== 'object' || Array.isArray(item)) continue
        const id = typeof (item as Record<string, unknown>).id === 'string' ? String((item as Record<string, unknown>).id).trim() : ''
        if (id) providerIds.add(id)
      }
    }
    if (Array.isArray(record.profiles)) {
      for (const item of record.profiles) {
        if (!item || typeof item !== 'object' || Array.isArray(item)) continue
        const id = typeof (item as Record<string, unknown>).id === 'string' ? String((item as Record<string, unknown>).id).trim() : ''
        if (id) profileIds.add(id)
      }
    }
  }
  const profileId = searchParams.get('profileId')?.trim()
  if (profileId) profileIds.add(profileId)
  return { providerIds: [...providerIds], profileIds: [...profileIds] }
}

function ensureUrlSettingsProfileIds(value: unknown, currentSettings: Partial<AppSettings> | unknown) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return value
  const record = value as Record<string, unknown>
  if (!Array.isArray(record.profiles)) return value
  const current = normalizeSettings(currentSettings)
  const usedIds = new Set(current.profiles.map((profile) => profile.id))
  const explicitIds = new Set<string>()
  const emittedIds = new Set<string>()
  for (const item of record.profiles) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue
    const id = typeof (item as { id?: unknown }).id === 'string' ? (item as { id: string }).id.trim() : ''
    if (id) {
      usedIds.add(id)
      explicitIds.add(id)
    }
  }
  return {
    ...record,
    profiles: record.profiles.map((item) => {
      if (!item || typeof item !== 'object' || Array.isArray(item)) return item
      const profile = item as Record<string, unknown>
      if (typeof profile.id === 'string' && profile.id.trim() && !emittedIds.has(profile.id.trim())) {
        emittedIds.add(profile.id.trim())
        return { ...profile, id: profile.id.trim() }
      }
      if (typeof profile.id !== 'string' || !profile.id.trim()) {
        const normalized = normalizeSettings({ customProviders: record.customProviders, profiles: [profile] }).profiles[0]
        const key = getApiProfileContentKey(normalized)
        const existing = current.profiles.find((saved) =>
          !explicitIds.has(saved.id) && !emittedIds.has(saved.id)
          && getApiProfileContentKey(saved) === key)
        if (existing) {
          emittedIds.add(existing.id)
          return { ...profile, id: existing.id }
        }
      }
      return { ...profile, id: createUrlProfileId(usedIds) }
    }),
  }
}

export function activateFirstImportedProfile(settings: AppSettings, importedSettings: unknown): AppSettings {
  if (!importedSettings || typeof importedSettings !== 'object' || Array.isArray(importedSettings)) return settings

  const record = importedSettings as Record<string, unknown>
  if (!Array.isArray(record.profiles) || record.profiles.length === 0) return settings

  const imported = normalizeSettings({
    customProviders: record.customProviders,
    profiles: record.profiles,
  })
  const importedProfile = imported.profiles[0]
  const importedById = settings.profiles.find((profile) => profile.id === importedProfile.id)
  if (importedById) return normalizeSettings({ ...settings, activeProfileId: importedById.id })
  const activeProfile = findEquivalentApiProfile(settings, importedProfile, imported.customProviders)

  return activeProfile
    ? normalizeSettings({ ...settings, activeProfileId: activeProfile.id })
    : settings
}

/**
 * 仅展示预置配置模式：从 URL 参数中提取可覆盖的字段，patch 到当前活跃配置上。
 * 不新建配置、不导入自定义服务商、不切换 provider。
 */
function buildPresetConfigOnlySettingsFromUrlParams(currentSettings: Partial<AppSettings> | unknown, searchParams: URLSearchParams, apiKeyOnly = false): Partial<AppSettings> {
  const settings = normalizeSettings(currentSettings)
  const requestedProfileId = searchParams.get('profileId')?.trim() ?? ''
  const requestedProfile = requestedProfileId && isPresetProfile(requestedProfileId)
    ? settings.profiles.find((profile) => profile.id === requestedProfileId)
    : undefined
  if (requestedProfileId && !requestedProfile) return {}
  const targetProfile = requestedProfile ?? settings.profiles.find((profile) => profile.id === settings.activeProfileId) ?? settings.profiles[0]
  if (!targetProfile) return {}

  const isOpenAI = targetProfile.provider === 'openai'
  const patch: Partial<typeof targetProfile> = {}

  // 从 ?settings= JSON 中提取同 provider 的 profile 字段
  const importedSettings = ensureUrlSettingsProfileIds(getUrlSettingsPayload(searchParams), currentSettings)
  if (importedSettings && typeof importedSettings === 'object' && !Array.isArray(importedSettings)) {
    const profiles = (importedSettings as Record<string, unknown>).profiles
    if (Array.isArray(profiles)) {
      const matched = (requestedProfile ? profiles.find((item) => {
        if (!item || typeof item !== 'object' || Array.isArray(item)) return false
        const profile = item as Record<string, unknown>
        return profile.id === requestedProfile.id && (profile.provider === undefined || profile.provider === targetProfile.provider)
      }) : profiles.find((item) => {
        if (!item || typeof item !== 'object' || Array.isArray(item)) return false
        const provider = (item as Record<string, unknown>).provider
        return provider === undefined || provider === targetProfile.provider
      })) as Record<string, unknown> | undefined
      if (matched) {
        if (typeof matched.apiKey === 'string') patch.apiKey = matched.apiKey
        if (!apiKeyOnly) {
          if (typeof matched.name === 'string' && matched.name.trim()) patch.name = matched.name.trim()
          if (typeof matched.baseUrl === 'string') patch.baseUrl = matched.baseUrl
          Object.assign(patch, getUrlModelFields(matched))
          if (typeof matched.svgModel === 'string') patch.svgModel = matched.svgModel.trim() || undefined
          const svgMode = readSvgMode(matched.svgMode, matched.svgDirectOutput)
          if (svgMode) patch.svgMode = svgMode
          if (matched.svgReasoningEffort !== undefined) patch.svgReasoningEffort = normalizeReasoningEffort(matched.svgReasoningEffort)
          if (typeof matched.timeout === 'number' && Number.isFinite(matched.timeout)) patch.timeout = matched.timeout
          if (typeof matched.apiProxy === 'boolean') patch.apiProxy = matched.apiProxy
          if (typeof matched.responseFormatB64Json === 'boolean') patch.responseFormatB64Json = matched.responseFormatB64Json
          if (matched.transparentBackgroundMethod === 'api' || matched.transparentBackgroundMethod === 'local') {
            patch.transparentBackgroundMethod = matched.transparentBackgroundMethod
          }
          if (targetProfile.provider !== 'fal' && typeof matched.codexCli === 'boolean') patch.codexCli = matched.codexCli
          if (isOpenAI) {
            if (typeof matched.streamImages === 'boolean') patch.streamImages = matched.streamImages
            if (matched.streamPartialImages !== undefined) patch.streamPartialImages = normalizeStreamPartialImages(matched.streamPartialImages)
          }
        }
      }
    }
  }

  // 查询参数覆盖（优先级高于 settings JSON）
  const apiUrlParam = searchParams.get('apiUrl')
  const apiKeyParam = searchParams.get('apiKey')
  const profileNameParam = searchParams.get('profileName')
  const transparentBackgroundMethodParam = searchParams.get('transparentBackgroundMethod')
  if (apiKeyParam !== null) patch.apiKey = apiKeyParam.trim()
  if (!apiKeyOnly) {
    Object.assign(patch, parseOptionalProfileParams(searchParams))
    if (profileNameParam?.trim()) patch.name = profileNameParam.trim()
    if (apiUrlParam !== null) patch.baseUrl = normalizeBaseUrl(apiUrlParam.trim(), targetProfile.provider === 'google' ? 'v1beta' : targetProfile.provider === 'bytedance' ? 'v3' : 'v1')
    Object.assign(patch, getUrlModelFields(Object.fromEntries(searchParams)))
    if (transparentBackgroundMethodParam === 'api' || transparentBackgroundMethodParam === 'local') {
      patch.transparentBackgroundMethod = transparentBackgroundMethodParam
    }
  }
  if (targetProfile.provider !== 'fal' && !apiKeyOnly) {
    const codexCliParam = searchParams.get('codexCli')
    if (codexCliParam !== null) patch.codexCli = codexCliParam.trim().toLowerCase() === 'true'
  }
  if (isOpenAI && !apiKeyOnly) {
    const streamImagesParam = searchParams.get('streamImages')
    const streamPartialImagesParam = searchParams.get('streamPartialImages')
    if (streamImagesParam !== null) patch.streamImages = streamImagesParam.trim().toLowerCase() === 'true'
    if (streamPartialImagesParam !== null) patch.streamPartialImages = normalizeStreamPartialImages(streamPartialImagesParam)
  }

  if (Object.keys(patch).length === 0 && !requestedProfile) return {}

  return normalizeSettings({
    ...settings,
    profiles: settings.profiles.map((profile) =>
      profile.id === targetProfile.id ? { ...profile, ...patch } : profile,
    ),
    activeProfileId: requestedProfile?.id ?? settings.activeProfileId,
  })
}

export function hasUrlSettingParams(searchParams: URLSearchParams) {
  return URL_SETTING_KEYS.some((key) => searchParams.has(key))
}

export function clearUrlSettingParams(searchParams: URLSearchParams) {
  for (const key of URL_SETTING_KEYS) searchParams.delete(key)
}

function buildRegularSettingsFromUrlParams(currentSettings: Partial<AppSettings> | unknown, searchParams: URLSearchParams): Partial<AppSettings> {
  const importedSettings = ensureUrlSettingsProfileIds(getUrlSettingsPayload(searchParams), currentSettings)
  const profileIdParam = searchParams.get('profileId')
  const apiUrlParam = searchParams.get('apiUrl')
  const apiKeyParam = searchParams.get('apiKey')
  const codexCliParam = searchParams.get('codexCli')
  const profileNameParam = searchParams.get('profileName')
  const profileName = profileNameParam?.trim() ?? ''
  const streamImagesParam = searchParams.get('streamImages')
  const streamPartialImagesParam = searchParams.get('streamPartialImages')
  const transparentBackgroundMethodParam = searchParams.get('transparentBackgroundMethod')
  const transparentBackgroundMethod: ApiProfile['transparentBackgroundMethod'] | undefined = transparentBackgroundMethodParam === 'api' || transparentBackgroundMethodParam === 'local'
    ? transparentBackgroundMethodParam
    : undefined
  const modelFields = getUrlModelFields(Object.fromEntries(searchParams))

  const optionalParams = parseOptionalProfileParams(searchParams)
  const hasOptionalParams = Object.keys(optionalParams).length > 0
  const hasProfileParams = hasOptionalParams || apiUrlParam !== null || apiKeyParam !== null || codexCliParam !== null || modelFields.model !== undefined || profileNameParam !== null || streamImagesParam !== null || streamPartialImagesParam !== null
  const current = normalizeSettings(currentSettings)
  const merged = importedSettings == null ? undefined : mergeImportedSettings(current, importedSettings)
  // URL 仅导入 API 配置，其他设置沿用本地值；复用相同配置时保留本地的默认标记，分享链接不携带该标记
  const settings = merged
    ? activateFirstImportedProfile(normalizeSettings({
        ...current,
        customProviders: merged.customProviders,
        profiles: merged.profiles.map((profile) => {
          const existing = current.profiles.find((item) => item.id === profile.id)
          return existing && getApiProfileContentKey(existing) === getApiProfileContentKey(profile) ? existing : profile
        }),
      }), importedSettings)
    : current

  const requestedProfileId = profileIdParam?.trim() ?? ''
  const requestedNonOpenAIProfile = requestedProfileId
    ? settings.profiles.find((item) => item.id === requestedProfileId && item.provider !== 'openai')
    : undefined
  if (requestedNonOpenAIProfile && (hasOptionalParams || transparentBackgroundMethod !== undefined || (requestedNonOpenAIProfile.provider !== 'fal' && codexCliParam !== null))) {
    return normalizeSettings({
      ...settings,
      profiles: settings.profiles.map((item) => item.id === requestedProfileId
        ? {
            ...item,
            ...optionalParams,
            ...(requestedNonOpenAIProfile.provider !== 'fal' && codexCliParam !== null ? { codexCli: codexCliParam.trim().toLowerCase() === 'true' } : {}),
            ...(transparentBackgroundMethod ? { transparentBackgroundMethod } : {}),
          }
        : item),
      activeProfileId: requestedProfileId,
    })
  }

  if (!requestedProfileId && transparentBackgroundMethod !== undefined && !hasProfileParams) {
    return normalizeSettings({
      ...settings,
      profiles: settings.profiles.map((item) => item.id === settings.activeProfileId ? { ...item, transparentBackgroundMethod } : item),
    })
  }

  if (hasProfileParams || transparentBackgroundMethod !== undefined) {
    const existingById = requestedProfileId
      ? settings.profiles.find((item) => item.id === requestedProfileId && item.provider === 'openai')
      : undefined
    if (existingById) {
      const patch: Partial<typeof existingById> = { ...optionalParams }
      if (apiUrlParam !== null) patch.baseUrl = normalizeBaseUrl(apiUrlParam.trim())
      if (apiKeyParam !== null) patch.apiKey = apiKeyParam.trim()
      Object.assign(patch, modelFields)
      if (profileName) patch.name = profileName
      if (codexCliParam !== null) patch.codexCli = codexCliParam.trim().toLowerCase() === 'true'
      if (streamImagesParam !== null) patch.streamImages = streamImagesParam.trim().toLowerCase() === 'true'
      if (streamPartialImagesParam !== null) patch.streamPartialImages = normalizeStreamPartialImages(streamPartialImagesParam)
      if (transparentBackgroundMethod !== undefined) patch.transparentBackgroundMethod = transparentBackgroundMethod

      return normalizeSettings({
        ...settings,
        profiles: settings.profiles.map((item) => item.id === requestedProfileId ? { ...item, ...patch } : item),
        activeProfileId: requestedProfileId,
      })
    }

    const profile = createDefaultOpenAIProfile({
      id: requestedProfileId || createUrlProfileId(new Set(settings.profiles.map((item) => item.id))),
      name: 'URL 参数配置',
      ...optionalParams,
      model: '',
      ...modelFields,
    })
    if (apiUrlParam !== null) profile.baseUrl = normalizeBaseUrl(apiUrlParam.trim())
    if (apiKeyParam !== null) profile.apiKey = apiKeyParam.trim()
    if (profileName) profile.name = profileName
    if (codexCliParam !== null) profile.codexCli = codexCliParam.trim().toLowerCase() === 'true'
    if (streamImagesParam !== null) profile.streamImages = streamImagesParam.trim().toLowerCase() === 'true'
    if (streamPartialImagesParam !== null) profile.streamPartialImages = normalizeStreamPartialImages(streamPartialImagesParam)
    if (transparentBackgroundMethod !== undefined) profile.transparentBackgroundMethod = transparentBackgroundMethod

    const conflictingById = requestedProfileId ? settings.profiles.find((item) => item.id === requestedProfileId) : null
    if (conflictingById) {
      return normalizeSettings({
        ...settings,
        profiles: settings.profiles.map((item) => item.id === requestedProfileId ? { ...profile, isDefault: item.isDefault } : item),
        activeProfileId: requestedProfileId,
      })
    }

    const existingProfile = settings.profiles.find((item) =>
      getProfileDedupKey(item) === getProfileDedupKey(profile) &&
      (!profileName || item.name.trim() === profileName)
    )
    if (existingProfile) {
      return normalizeSettings({ ...settings, activeProfileId: existingProfile.id })
    }

    return normalizeSettings({
      ...settings,
      profiles: [...settings.profiles, profile],
      activeProfileId: profile.id,
    })
  }

  return importedSettings == null ? {} : settings
}

export function buildSettingsFromUrlParams(currentSettings: Partial<AppSettings> | unknown, searchParams: URLSearchParams): Partial<AppSettings> {
  const result = isPresetConfigOnlyEnabled()
    ? buildPresetConfigOnlySettingsFromUrlParams(currentSettings, searchParams, isPresetConfigParamsLocked())
    : buildRegularSettingsFromUrlParams(currentSettings, searchParams)
  return result
}
