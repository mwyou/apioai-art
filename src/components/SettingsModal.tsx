import { t as tr, profileDisplayName, uiMessage } from '../lib/i18n'
import { DEFAULT_SVG_MODE, GALLERY_PROTOCOLS, SVG_MODE_LABELS, getGalleryChannel } from '../lib/galleryChannels'
import { shouldReturnBase64 } from '../lib/apiProfiles'
import { useEffect, useLayoutEffect, useRef, useState, useCallback } from 'react'
import { createPortal } from 'react-dom'
import { readText } from '@tauri-apps/plugin-clipboard-manager'
import { customProviderSupportsNativeTransparentBackground } from '../lib/customProviderCapabilities'
import { hasActiveDataOperations, trackDataTransfer } from '../lib/dataOperations'
import { useSettingsDataTransfer } from '../lib/dataProgress'
import { isApiProxyAvailable, isApiProxyLocked, readClientDevProxyConfig } from '../lib/devProxy'
import { getImageModelFamily, isGptImage26PlusModel } from '../lib/imageModels'
import { hasWindowControls, isAndroidApp, isTauri } from '../lib/platform'
import { useStore, exportData, importData, clearData, type SettingsTab } from '../store'
import {
  createDefaultOpenAIProfile,
  NATIVE_IMAGE_PROVIDERS,
  DEFAULT_FAL_BASE_URL,
  DEFAULT_BASE_URL, DEFAULT_API_TIMEOUT,
  findEquivalentApiProfile,
  getApiProviderLabel,
  getActiveApiProfile,
  getCustomProviderDefinition,
  importCustomProviderSettingsFromJson,
  getDefaultApiProfileId,
  isOpenAICompatibleProvider,
  mergeImportedSettings,
  normalizeSettings,
  normalizeStreamPartialImages,
  resolveApiProfileModel,
  splitModelList,
  switchApiProfileProvider,
} from '../lib/apiProfiles'
import {
  getDefaultPresetProfileId,
  getPresetProfileDescription,
  getPresetProfileIds,
  isPresetConfigDeletionPrevented,
  isPresetConfigOnlyEnabled,
  isPresetProvider,
  isPresetProviderDeletionPrevented,
  isPresetProfileLocked,
  isPresetProviderLocked,
} from '../lib/presetConfig'
import { copyTextToClipboard, getClipboardFailureMessage } from '../lib/clipboard'
import { createCustomProfileImportUrl, createOpenAIProfileImportUrl } from '../lib/profileImportUrl'
import { getProfileImportBaseUrl, handledImportLinks } from '../lib/importLink'
import { requestBrowserNotificationPermission, type BrowserNotificationPermissionResult } from '../lib/browserNotification'
import { REASONING_EFFORT_VALUES, type ApiProfile, type AppSettings, type CustomProviderDefinition, type ReasoningEffort, type SvgMode, type ZipDownloadRoute } from '../types'
import {
  customProviderPrompt,
  DEFAULT_CUSTOM_PROVIDER_JSON,
} from '../lib/settingsCustomProvider'
import { useCloseOnEscape } from '../hooks/useCloseOnEscape'
import { usePreventBackgroundScroll } from '../hooks/usePreventBackgroundScroll'
import { DEFAULT_DROPDOWN_MAX_HEIGHT, DROPDOWN_PANEL_CLASS, DROPDOWN_SCROLL_CLASS, getDropdownMaxHeight } from '../lib/dropdown'
import {
  buildCustomProvider,
  getApiProfileDeleteBlock,
  getCustomProviderDeleteBlock,
  isAsyncCustomProvider,
  isProfileApiProxyEligible,
  newId,
  prepareSettingsForCommit,
  removeApiProfile,
  removeCustomProvider,
  switchProfileProtocol,
} from '../lib/settingsActions'
import Select from './Select'
import BrandLabel from './BrandLabel'
import { Checkbox } from './Checkbox'
import ViewportTooltip from './ViewportTooltip'
import { ChevronDownIcon, CloseIcon, CopyIcon, TrashIcon, ExportIcon, ImportIcon, DragHandleIcon, LinkIcon, HelpCircleIcon } from './icons'
import { TooltipButton } from './TooltipButton'
import GeneralSettingsTab from './settings/GeneralSettingsTab'
import ModelIdInput from './settings/ModelIdInput'
import WorkspaceSwitch from './WorkspaceSwitch'
import AgentApiSettings from './settings/AgentApiSettings'
import AppearanceSettingsTab from './settings/AppearanceSettingsTab'
import FontLicensesModal from './settings/FontLicensesModal'
import CustomProviderModal from './settings/CustomProviderModal'
import ProfileImportUrlModal, { type CopyImportUrlOptions } from './settings/ProfileImportUrlModal'
import ZipDownloadRouteModal, { ZIP_DOWNLOAD_ROUTE_OPTIONS } from './settings/ZipDownloadRouteModal'
import StorageInfoSection from './settings/StorageInfoSection'
import MarkdownRenderer from './MarkdownRenderer'

const ADD_CUSTOM_PROVIDER_VALUE = '__add_custom_provider__'
const COPY_IMPORT_URL_OPTIONS_STORAGE_KEY = 'apioai-art.copy-import-url-options'

const DEFAULT_COPY_IMPORT_URL_OPTIONS = {
  useNewApiAddress: false,
  useNewApiKey: true,
  useNewApiModel: false,
}

type ProfileImportUrlOptions = CopyImportUrlOptions & { includeApiKey: boolean }

function readCopyImportUrlOptions(): CopyImportUrlOptions {
  if (typeof window === 'undefined') return DEFAULT_COPY_IMPORT_URL_OPTIONS

  try {
    const saved = window.localStorage.getItem(COPY_IMPORT_URL_OPTIONS_STORAGE_KEY)
    if (!saved) return DEFAULT_COPY_IMPORT_URL_OPTIONS

    const parsed = JSON.parse(saved) as Partial<CopyImportUrlOptions> | null
    if (!parsed || typeof parsed !== 'object') return DEFAULT_COPY_IMPORT_URL_OPTIONS


    return {
      useNewApiAddress: Boolean(parsed.useNewApiAddress),
      useNewApiKey: parsed.useNewApiKey === undefined ? true : Boolean(parsed.useNewApiKey),
      useNewApiModel: Boolean(parsed.useNewApiModel),
    }
  } catch {
    return DEFAULT_COPY_IMPORT_URL_OPTIONS
  }
}

function saveCopyImportUrlOptions(options: CopyImportUrlOptions) {
  if (typeof window === 'undefined') return

  try {
    window.localStorage.setItem(COPY_IMPORT_URL_OPTIONS_STORAGE_KEY, JSON.stringify({
      useNewApiAddress: options.useNewApiAddress,
      useNewApiKey: options.useNewApiKey,
      useNewApiModel: options.useNewApiModel,
    }))
  } catch {
    // localStorage 不可用时只保留当前会话状态。
  }
}

function isPristineNewOpenAIProfile(profile: ApiProfile) {
  const defaultProfile = createDefaultOpenAIProfile({ id: profile.id, name: '新配置' })
  return (profile.name === '新配置' || profile.name === 'New profile') &&
    profile.provider === 'openai' &&
    profile.baseUrl === DEFAULT_BASE_URL &&
    profile.apiKey === '' &&
    !profile.model &&
    (profile.svgMode ?? DEFAULT_SVG_MODE) === (defaultProfile.svgMode ?? DEFAULT_SVG_MODE) && !profile.svgSeparateConnection && !profile.svgBaseUrl && !profile.svgApiKey &&
    !profile.svgModel &&
    !profile.svgReasoningEffort &&
    profile.timeout === DEFAULT_API_TIMEOUT &&
    profile.codexCli === false &&
    profile.apiProxy === defaultProfile.apiProxy &&
    profile.streamImages === defaultProfile.streamImages &&
    profile.streamPartialImages === defaultProfile.streamPartialImages &&
    profile.transparentBackgroundMethod === defaultProfile.transparentBackgroundMethod
}

function getImportedProfileFromMergedSettings(
  nextSettings: AppSettings,
  previousProfileIds: Set<string>,
  importedSettings: { customProviders: CustomProviderDefinition[], profiles: ApiProfile[] },
) {
  const existingProfile = importedSettings.profiles
    .map((profile) => findEquivalentApiProfile(nextSettings, profile, importedSettings.customProviders))
    .find((profile): profile is ApiProfile => profile != null && previousProfileIds.has(profile.id))
  if (existingProfile) return existingProfile

  return nextSettings.profiles.find((profile) => !previousProfileIds.has(profile.id)) ?? nextSettings.profiles[0]
}


export default function SettingsModal() {
  const showSettings = useStore((s) => s.showSettings)
  const settingsTabRequest = useStore((s) => s.settingsTabRequest)
  const setShowSettings = useStore((s) => s.setShowSettings)
  const settings = useStore((s) => s.settings)
  const setSettings = useStore((s) => s.setSettings)
  const dismissPresetProfile = useStore((s) => s.dismissPresetProfile)
  const dismissPresetProvider = useStore((s) => s.dismissPresetProvider)
  const restorePresetProvider = useStore((s) => s.restorePresetProvider)
  const reusedTaskApiProfileId = useStore((s) => s.reusedTaskApiProfileId)
  const setReusedTaskApiProfile = useStore((s) => s.setReusedTaskApiProfile)
  const setConfirmDialog = useStore((s) => s.setConfirmDialog)
  const showToast = useStore((s) => s.showToast)
  const hasRunningOperations = useStore((s) => hasActiveDataOperations(s.tasks))
  const importInputRef = useRef<HTMLInputElement>(null)
  const profileMenuRef = useRef<HTMLDivElement>(null)
  const profileMenuTriggerRef = useRef<HTMLButtonElement>(null)
  const dataTransferToastAtRef = useRef(0)

  const profileImportUrlTooltipTimerRef = useRef<number | null>(null)
  const duplicateProfileTooltipTimerRef = useRef<number | null>(null)
  const settingsScrollBoundaryRef = useRef<HTMLDivElement>(null)
  const customProviderScrollBoundaryRef = useRef<HTMLDivElement>(null)
  const zipDownloadRouteScrollBoundaryRef = useRef<HTMLDivElement>(null)
  const fontLicensesScrollBoundaryRef = useRef<HTMLDivElement>(null)
  const tabScrollRef = useRef<HTMLDivElement>(null)
  // 各选项卡共用一个滚动容器，按选项卡记录滚动位置，切换时各自恢复
  const tabScrollTopsRef = useRef<Partial<Record<SettingsTab, number>>>({})
  
  const [draft, setDraft] = useState<AppSettings>(normalizeSettings(settings))
  const [timeoutInput, setTimeoutInput] = useState(String(getActiveApiProfile(settings).timeout))
  const [showApiKey, setShowApiKey] = useState(false)
  const [showProfileMenu, setShowProfileMenu] = useState(false)
  const [profileMenuMaxHeight, setProfileMenuMaxHeight] = useState(DEFAULT_DROPDOWN_MAX_HEIGHT)
  const [showCustomProviderImport, setShowCustomProviderImport] = useState(false)
  const [showZipDownloadRouteManager, setShowZipDownloadRouteManager] = useState(false)
  const [showFontLicenses, setShowFontLicenses] = useState(false)
  const [editingCustomProviderId, setEditingCustomProviderId] = useState<string | null>(null)
  const [customProviderJson, setCustomProviderJson] = useState(DEFAULT_CUSTOM_PROVIDER_JSON)
  const [customProviderImportError, setCustomProviderImportError] = useState<string | null>(null)
  const [profileImportUrlTooltipVisible, setProfileImportUrlTooltipVisible] = useState(false)
  const [duplicateProfileTooltipVisible, setDuplicateProfileTooltipVisible] = useState(false)
  const [activeTab, setActiveTab] = useState<SettingsTab>('api')
  const apiTab = activeTab === 'api' || activeTab === 'agent'
  const lastApiTab = useRef<'api' | 'agent'>('api')
  useEffect(() => { if (activeTab === 'api' || activeTab === 'agent') lastApiTab.current = activeTab }, [activeTab])
  const [exportConfig, setExportConfig] = useState(true)
  const [exportTasks, setExportTasks] = useState(true)
  const [importConfig, setImportConfig] = useState(true)
  const [importTasks, setImportTasks] = useState(true)
  const [clearConfig, setClearConfig] = useState(true)
  const [clearTasks, setClearTasks] = useState(true)
  const dataTransferMode = useSettingsDataTransfer((s) => s.mode)
  const isExportingData = dataTransferMode === 'export'
  const isImportingData = dataTransferMode === 'import'
  const [isImportingJson, setIsImportingJson] = useState(false)
  const [draggedProfileId, setDraggedProfileId] = useState<string | null>(null)
  const [dragOverProfileId, setDragOverProfileId] = useState<string | null>(null)
  const [dragDropPosition, setDragDropPosition] = useState<'before' | 'after' | null>(null)
  const [profileTouchDragPreview, setProfileTouchDragPreview] = useState<{
    label: string
    providerLabel: string
    x: number
    y: number
    width: number
    height: number
    offsetX: number
    offsetY: number
  } | null>(null)
  const profileTouchDragRef = useRef<{ id: string, startX: number, startY: number, moved: boolean } | null>(null)
  const [copyImportUrlProfile, setCopyImportUrlProfile] = useState<ApiProfile | null>(null)
  const [copyImportUrlOptions, setCopyImportUrlOptions] = useState<CopyImportUrlOptions>(readCopyImportUrlOptions)

  const apiProxyConfig = readClientDevProxyConfig()
  const apiProxyAvailable = isApiProxyAvailable(apiProxyConfig)
  const apiProxyLocked = isApiProxyLocked(apiProxyConfig)
  const presetConfigOnly = isPresetConfigOnlyEnabled()
  const presetDeletionPrevented = isPresetConfigDeletionPrevented()
  const presetProfileIds = getPresetProfileIds()
  const visibleProfiles = presetConfigOnly
    ? draft.profiles.filter((profile) => presetProfileIds.has(profile.id))
    : draft.profiles
  const profileMenuDisabled = presetConfigOnly && visibleProfiles.length <= 1
  const defaultProfileId = getDefaultPresetProfileId() ?? getDefaultApiProfileId(draft)
  const activeProfile = draft.profiles.find((profile) => profile.id === draft.activeProfileId) ?? draft.profiles[0] ?? getActiveApiProfile(draft)
  const activeChannel = getGalleryChannel(activeProfile.id)
  const activePresetDescription = getPresetProfileDescription(activeProfile.id)
  const activeProfileLocked = isPresetProfileLocked(activeProfile.id)
  const svgMode = activeProfile.svgMode ?? DEFAULT_SVG_MODE
  const activeProviderIsOpenAICompatible = isOpenAICompatibleProvider(draft, activeProfile.provider)
  const nativeImageProvider = activeProfile.provider === 'google' || activeProfile.provider === 'xai' || activeProfile.provider === 'bytedance' ? NATIVE_IMAGE_PROVIDERS[activeProfile.provider] : null
  const activeProviderUsesApiUrl = activeProviderIsOpenAICompatible || activeProfile.provider === 'fal' || Boolean(nativeImageProvider)
  const activeCustomProvider = getCustomProviderDefinition(draft, activeProfile.provider)
  const resolvedActiveProfile = resolveApiProfileModel(activeProfile, undefined, activeCustomProvider)
  const activeImageFamily = getImageModelFamily(resolvedActiveProfile)
  const activeCustomProviderSupportsNativeTransparentBackground = (!activeImageFamily || activeImageFamily === 'seedream') && (!activeCustomProvider || customProviderSupportsNativeTransparentBackground(activeCustomProvider, resolvedActiveProfile.model))
  const activeProfileApiProxyEligible = isProfileApiProxyEligible(draft, activeProfile)
  const activeCustomProviderAsync = isAsyncCustomProvider(activeCustomProvider)
  const showSvgModel = !activeProfile.codexCli && (activeProfile.provider in GALLERY_PROTOCOLS || splitModelList(activeProfile.model).some(isGptImage26PlusModel))
  const apiProxyChecked = activeProfileApiProxyEligible && (apiProxyLocked || activeProfile.apiProxy)
  const apiProxyEnabled = apiProxyAvailable && activeProfileApiProxyEligible && apiProxyChecked
  const modelConnection = activeProfile.provider in GALLERY_PROTOCOLS ? {
    baseUrl: activeProfile.baseUrl, apiKey: activeProfile.apiKey, useProxy: apiProxyEnabled, protocol: activeProfile.provider,
  } : undefined
  const svgConnection = activeProfile.svgSeparateConnection ? {
    baseUrl: activeProfile.svgBaseUrl ?? '', apiKey: activeProfile.svgApiKey ?? '', useProxy: false,
  } : modelConnection && { ...modelConnection, protocol: 'openai' as const }
  const providerOrder = draft.providerOrder ?? []
  const unorderedProviderOptions = [
    ...Object.entries(GALLERY_PROTOCOLS).map(([value, label]) => ({ label: tr(label), value, draggable: true })),
    ...(!(activeProfile.provider in GALLERY_PROTOCOLS) && !draft.customProviders.some((p) => p.id === activeProfile.provider)
      ? [{ label: getApiProviderLabel(draft, activeProfile.provider), value: activeProfile.provider, draggable: false }]
      : []),
    ...draft.customProviders.map((provider) => {
      const actions = [
        ...(!presetConfigOnly && !isPresetProviderLocked(provider.id) ? [{ label: tr('编辑'), icon: 'edit' as const, onClick: () => openEditCustomProvider(provider) }] : []),
        ...(!presetConfigOnly && !isPresetProviderDeletionPrevented(provider.id, draft.profiles) ? [{
          label: tr('删除'),
          icon: 'delete' as const,
          variant: 'danger' as const,
          onClick: () => confirmDeleteCustomProvider(provider),
        }] : []),
      ]
      return {
        label: provider.name,
        value: provider.id,
        draggable: true,
        actions: actions.length ? actions : undefined,
      }
    }),
  ]

  const providerOptions = [
    ...(!presetConfigOnly && !activeProfileLocked
      ? [{ label: tr('创建自定义服务商'), value: ADD_CUSTOM_PROVIDER_VALUE, variant: 'action' as const }]
      : []),
    ...unorderedProviderOptions.sort((a, b) => {
      const aIndex = providerOrder.indexOf(String(a.value))
      const bIndex = providerOrder.indexOf(String(b.value))
      return (aIndex < 0 ? providerOrder.length : aIndex) - (bIndex < 0 ? providerOrder.length : bIndex)
    })
  ]

  const enabledZipDownloadRouteCount = ZIP_DOWNLOAD_ROUTE_OPTIONS
    .filter((option) => draft.zipDownloadRoutes.includes(option.route))
    .length

  const zipDownloadRouteSummary = enabledZipDownloadRouteCount
    ? tr('已开启 {0} 项使用压缩包进行批量下载的途径', enabledZipDownloadRouteCount)
    : tr('未开启任何使用压缩包进行批量下载的途径')

  // 外部导入配置时，设置页的草稿也要跟随已保存的配置。
  const draftSourceRef = useRef<AppSettings | null>(null)

  useEffect(() => {
    if (!showSettings) {
      draftSourceRef.current = null
      tabScrollTopsRef.current = {}
      return
    }
    if (draftSourceRef.current === settings) return

    draftSourceRef.current = settings
    const normalizedSettings = normalizeSettings(settings)
    const displaySettings = normalizedSettings.reuseTaskApiProfileTemporarily && reusedTaskApiProfileId && normalizedSettings.profiles.some((profile) => profile.id === reusedTaskApiProfileId)
      ? normalizeSettings({ ...normalizedSettings, activeProfileId: reusedTaskApiProfileId })
      : normalizedSettings
    const nextDraft = normalizeSettings({
      ...displaySettings,
      profiles: displaySettings.profiles.map((profile) => ({
        ...profile,
        // 客户端不使用代理，但保留已保存的设置，导回网页版时仍然有效
        apiProxy: isProfileApiProxyEligible(displaySettings, profile) && apiProxyAvailable
          ? (apiProxyLocked || profile.apiProxy)
          : isTauri && profile.apiProxy,
      })),
    })
    setDraft(nextDraft)
    setTimeoutInput(String(getActiveApiProfile(nextDraft).timeout))
  }, [apiProxyAvailable, apiProxyLocked, showSettings, settings, reusedTaskApiProfileId])

  useEffect(() => {
    setTimeoutInput(String(activeProfile.timeout))
  }, [activeProfile.id, activeProfile.timeout])

  // 设置打开期间首次保存（例如导出备份）时会询问并写入保存方式，同步到草稿，避免之后提交草稿时被改回
  useEffect(() => {
    setDraft((prev) => prev.saveLocationMode === settings.saveLocationMode ? prev : { ...prev, saveLocationMode: settings.saveLocationMode })
  }, [settings.saveLocationMode])

  useEffect(() => {
    if (showSettings && settingsTabRequest) setActiveTab(settingsTabRequest)
  }, [settingsTabRequest, showSettings])

  useLayoutEffect(() => {
    if (tabScrollRef.current) tabScrollRef.current.scrollTop = tabScrollTopsRef.current[activeTab] ?? 0
  }, [activeTab, showSettings])

  const updateProfileMenuMaxHeight = useCallback(() => {
    if (!profileMenuTriggerRef.current) return
    setProfileMenuMaxHeight(getDropdownMaxHeight(profileMenuTriggerRef.current))
  }, [])

  useEffect(() => {
    if (!showProfileMenu) return

    const handlePointerDown = (event: PointerEvent) => {
      if (profileMenuRef.current?.contains(event.target as Node)) return
      setShowProfileMenu(false)
    }

    updateProfileMenuMaxHeight()
    document.addEventListener('pointerdown', handlePointerDown)
    window.addEventListener('resize', updateProfileMenuMaxHeight)
    window.addEventListener('scroll', updateProfileMenuMaxHeight, true)
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown)
      window.removeEventListener('resize', updateProfileMenuMaxHeight)
      window.removeEventListener('scroll', updateProfileMenuMaxHeight, true)
    }
  }, [showProfileMenu, updateProfileMenuMaxHeight])

  useEffect(() => () => {
    if (profileImportUrlTooltipTimerRef.current != null) window.clearTimeout(profileImportUrlTooltipTimerRef.current)
    if (duplicateProfileTooltipTimerRef.current != null) window.clearTimeout(duplicateProfileTooltipTimerRef.current)
  }, [])

  useEffect(() => {
    if (!profileTouchDragPreview) return

    const preventTouchScroll = (event: TouchEvent) => {
      event.preventDefault()
    }
    const listenerOptions = { passive: false, capture: true } as AddEventListenerOptions
    const previousOverflow = document.body.style.overflow
    const previousOverscroll = document.body.style.overscrollBehavior

    document.body.style.overflow = 'hidden'
    document.body.style.overscrollBehavior = 'none'
    window.addEventListener('touchmove', preventTouchScroll, listenerOptions)

    return () => {
      document.body.style.overflow = previousOverflow
      document.body.style.overscrollBehavior = previousOverscroll
      window.removeEventListener('touchmove', preventTouchScroll, listenerOptions)
    }
  }, [profileTouchDragPreview])

  const clearProfileImportUrlTooltipTimer = () => {
    if (profileImportUrlTooltipTimerRef.current != null) {
      window.clearTimeout(profileImportUrlTooltipTimerRef.current)
      profileImportUrlTooltipTimerRef.current = null
    }
  }

  const clearDuplicateProfileTooltipTimer = () => {
    if (duplicateProfileTooltipTimerRef.current != null) {
      window.clearTimeout(duplicateProfileTooltipTimerRef.current)
      duplicateProfileTooltipTimerRef.current = null
    }
  }

  const commitSettings = (nextDraft: AppSettings) => {
    setSettings(prepareSettingsForCommit(nextDraft))
    draftSourceRef.current = useStore.getState().settings
    setDraft(draftSourceRef.current)
  }

  const setZipDownloadRouteEnabled = (route: ZipDownloadRoute, enabled: boolean) => {
    const nextRoutes = enabled
      ? Array.from(new Set([...draft.zipDownloadRoutes, route]))
      : draft.zipDownloadRoutes.filter((item) => item !== route)
    commitSettings({ ...draft, zipDownloadRoutes: nextRoutes })
  }

  const updateCopyImportUrlOptions = (patch: Partial<CopyImportUrlOptions>) => {
    setCopyImportUrlOptions((previous) => {
      const next = { ...previous, ...patch }
      saveCopyImportUrlOptions(next)
      return next
    })
  }

  const createProfileImportUrl = (profile: ApiProfile, options: ProfileImportUrlOptions) => {
    const pageUrl = getProfileImportBaseUrl(isTauri, window.location.href)
    if (profile.provider === 'openai' && !profile.svgSeparateConnection && !profile.svgBaseUrl && !profile.svgApiKey) return createOpenAIProfileImportUrl(pageUrl, profile, options)

    return createCustomProfileImportUrl(
      pageUrl,
      profile,
      draft.customProviders.find((item) => item.id === profile.provider),
      options,
    )
  }

  const copyProfileImportUrl = async (profile: ApiProfile, options: ProfileImportUrlOptions) => {
    try {
      const url = createProfileImportUrl(profile, options)
      await copyTextToClipboard(url)
      // 客户端切回窗口时会检查剪贴板，本机刚复制的链接不再提示导入
      handledImportLinks.add(url)
      const message = options.includeApiKey ? tr('导入 URL 已复制（包含 API Key）') : tr('导入 URL 已复制')
      showToast(isTauri ? tr('{0}，在其他设备的客户端中复制此链接后切回客户端即可导入', message) : message, 'success')
      setCopyImportUrlProfile(null)
    } catch (err) {
      showToast(getClipboardFailureMessage(tr('复制导入 URL 失败'), err), 'error')
    }
  }

  const confirmCopyProfileImportUrl = (profile: ApiProfile) => {
    setShowProfileMenu(false)
    setProfileImportUrlTooltipVisible(false)
    setCopyImportUrlProfile(profile)
    setCopyImportUrlOptions(readCopyImportUrlOptions())
  }

  const getDraftWithActiveProfilePatch = (patch: Partial<ApiProfile>) => ({
      ...draft,
      profiles: draft.profiles.map((profile) => profile.id === activeProfile.id ? { ...profile, ...patch } : profile),
    })

  const updateActiveProfile = (patch: Partial<ApiProfile>, commit = false) => {
    if (activeProfileLocked && (Object.keys(patch).length !== 1 || patch.apiKey === undefined)) return
    const nextDraft = getDraftWithActiveProfilePatch(patch)
    setDraft(nextDraft)
    if (commit) commitSettings(nextDraft)
  }

  const commitActiveProfilePatch = (patch: Partial<ApiProfile>) => {
    if (activeProfileLocked && (Object.keys(patch).length !== 1 || patch.apiKey === undefined)) return
    const nextDraft = getDraftWithActiveProfilePatch(patch)
    commitSettings(nextDraft)
  }

  const handleClose = () => {
    if (isExportingData || isImportingData) {
      showDataTransferBusyToast()
      return
    }
    if (showZipDownloadRouteManager) {
      setShowZipDownloadRouteManager(false)
      return
    }
    if (showFontLicenses) {
      setShowFontLicenses(false)
      return
    }
    if (activeTab === 'agent') {
      setSettings({ agentApi: draft.agentApi })
      setShowSettings(false)
      return
    }
    const nextTimeout = Number(timeoutInput)
    const normalizedTimeout =
      timeoutInput.trim() === '' || Number.isNaN(nextTimeout)
        ? DEFAULT_API_TIMEOUT
        : nextTimeout
    const nextDraft = {
      ...draft,
      profiles: activeProviderIsOpenAICompatible && !activeProfileLocked
        ? draft.profiles.map((profile) =>
            profile.id === activeProfile.id ? { ...profile, timeout: normalizedTimeout } : profile,
          )
        : draft.profiles,
    }
    commitSettings(nextDraft)
    setShowSettings(false)
  }

  const commitTimeout = useCallback(() => {
    if (activeProfileLocked || !isOpenAICompatibleProvider(draft, activeProfile.provider)) return
    const nextTimeout = Number(timeoutInput)
    const normalizedTimeout =
      timeoutInput.trim() === '' ? DEFAULT_API_TIMEOUT : Number.isNaN(nextTimeout) ? activeProfile.timeout : nextTimeout
    setTimeoutInput(String(normalizedTimeout))
    updateActiveProfile({ timeout: normalizedTimeout }, true)
  }, [draft, activeProfile.id, activeProfile.provider, activeProfile.timeout, activeProfileLocked, timeoutInput])

  const showNotificationPermissionMessage = (result: Exclude<BrowserNotificationPermissionResult, { ok: true }>) => {
    if (result.reason === 'unsupported') {
      showToast(isTauri ? tr('当前环境不支持系统通知') : tr('当前浏览器不支持系统通知'), 'error')
    } else if (result.reason === 'insecure') {
      showToast(tr('系统通知需要 HTTPS 或 localhost 安全上下文'), 'error')
    } else if (result.reason === 'denied') {
      showToast(isTauri ? tr('通知权限已被拒绝，请在系统设置中允许本应用发送通知') : tr('通知权限已被浏览器拒绝，请在地址栏左侧的网站设置中手动开启'), 'error')
    } else {
      showToast(tr('没有开启系统通知'), 'info')
    }
  }

  const toggleTaskCompletionNotification = async () => {
    if (draft.taskCompletionNotification) {
      commitSettings({ ...draft, taskCompletionNotification: false })
      return
    }

    const result = await requestBrowserNotificationPermission()
    if (result.ok) {
      commitSettings({ ...draft, taskCompletionNotification: true })
      showToast(tr('任务通知已开启'), 'success')
    } else {
      showNotificationPermissionMessage(result)
    }
  }

  const showDataTransferBusyToast = () => {
    const now = Date.now()
    if (now - dataTransferToastAtRef.current < 1000) return
    dataTransferToastAtRef.current = now
    showToast(dataTransferMode === 'export' ? tr('正在导出') : tr('正在导入'), 'info')
  }

  useEffect(() => {
    dataTransferToastAtRef.current = 0
    if (!dataTransferMode) return
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
    const preventKeyDown = (e: KeyboardEvent) => {
      e.preventDefault()
      e.stopImmediatePropagation()
      showDataTransferBusyToast()
    }
    window.addEventListener('keydown', preventKeyDown, true)
    return () => window.removeEventListener('keydown', preventKeyDown, true)
  }, [dataTransferMode, showToast])

  const blockDataTransferInteraction = (e: React.SyntheticEvent) => {
    if (!dataTransferMode) return
    e.preventDefault()
    e.stopPropagation()
    showDataTransferBusyToast()
  }

  const blockDataTransferClick = (e: React.SyntheticEvent) => {
    if (!dataTransferMode) return
    e.preventDefault()
    e.stopPropagation()
  }

  useCloseOnEscape(showSettings && !dataTransferMode, handleClose)
  usePreventBackgroundScroll(showSettings, showZipDownloadRouteManager ? zipDownloadRouteScrollBoundaryRef : showFontLicenses ? fontLicensesScrollBoundaryRef : showCustomProviderImport ? customProviderScrollBoundaryRef : settingsScrollBoundaryRef)

  if (!showSettings) return null

  const handleExport = async () => {
    if (exportTasks && hasRunningOperations) {
      showToast(tr('有任务正在进行，完成或停止后再导出'), 'error')
      return
    }
    useSettingsDataTransfer.setState({ mode: 'export' })
    try {
      await trackDataTransfer(() => exportData({ exportConfig, exportTasks }))
    } finally {
      useSettingsDataTransfer.setState({ mode: null })
    }
  }

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? [])
    if (files.length) {
      if (importTasks && hasRunningOperations) {
        showToast(tr('有任务正在进行，完成或停止后再导入'), 'error')
        e.target.value = ''
        return
      }
      useSettingsDataTransfer.setState({ mode: 'import' })
      try {
        const imported = await trackDataTransfer(() => importData(files, { importConfig: presetConfigOnly ? false : importConfig, importTasks }))
        if (imported) {
          const nextDraft = normalizeSettings(useStore.getState().settings)
          setDraft(nextDraft)
          setTimeoutInput(String(getActiveApiProfile(nextDraft).timeout))
          setShowProfileMenu(false)
        }
      } finally {
        useSettingsDataTransfer.setState({ mode: null })
      }
    }
    e.target.value = ''
  }

  const handleClearAllData = async () => {
    await trackDataTransfer(() => clearData({ clearConfig, clearTasks }))
    const nextDraft = normalizeSettings(useStore.getState().settings)
    setDraft(nextDraft)
    setTimeoutInput(String(getActiveApiProfile(nextDraft).timeout))
    setShowProfileMenu(false)
  }

  const createNewProfile = () => {
    if (presetConfigOnly) return
    setReusedTaskApiProfile(null)
    const profile = createDefaultOpenAIProfile({ id: newId('openai'), name: tr('新配置'), baseUrl: '', model: '' })
    const nextDraft = normalizeSettings({ 
        ...draft, 
        profiles: [...draft.profiles, profile],
        activeProfileId: profile.id
    })
    commitSettings(nextDraft)
    setShowProfileMenu(false)
  }

  const duplicateActiveProfile = () => {
    if (presetConfigOnly) return
    setReusedTaskApiProfile(null)
    setDuplicateProfileTooltipVisible(false)
    const profile: ApiProfile = {
      ...activeProfile,
      id: newId(activeProfile.provider === 'openai' ? 'openai' : 'profile'),
      isDefault: undefined,
      name: tr('{0}（复制）', profileDisplayName(activeProfile)),
    }
    const nextDraft = normalizeSettings({
      ...draft,
      profiles: [...draft.profiles, profile],
      activeProfileId: profile.id,
    })
    commitSettings(nextDraft)
    setShowProfileMenu(false)
  }

  const switchProfile = (id: string) => {
    if (presetConfigOnly && !presetProfileIds.has(id)) return
    setReusedTaskApiProfile(null)
    const nextDraft = normalizeSettings({ ...draft, activeProfileId: id })
    commitSettings(nextDraft)
    setShowProfileMenu(false)
  }
  
  const handleProfileDragStart = (e: React.DragEvent, id: string) => {
    if (presetConfigOnly) return
    setDraggedProfileId(id)
    e.dataTransfer.effectAllowed = 'move'
    e.dataTransfer.setData('text/plain', id)
  }

  const handleProfileDragOver = (e: React.DragEvent, targetId: string) => {
    e.preventDefault()
    e.dataTransfer.dropEffect = 'move'

    const targetElement = e.currentTarget as HTMLElement
    const rect = targetElement.getBoundingClientRect()
    const position = e.clientY >= rect.top + rect.height / 2 ? 'after' : 'before'

    if (dragOverProfileId !== targetId || dragDropPosition !== position) {
      setDragOverProfileId(targetId)
      setDragDropPosition(position)
    }

    const scrollContainer = targetElement.closest('.custom-scrollbar')
    if (scrollContainer) {
      const containerRect = scrollContainer.getBoundingClientRect()
      const scrollThreshold = 30

      if (e.clientY < containerRect.top + scrollThreshold) {
        scrollContainer.scrollTop -= 10
      } else if (e.clientY > containerRect.bottom - scrollThreshold) {
        scrollContainer.scrollTop += 10
      }
    }
  }

  const handleProfileDragEnd = () => {
    setDraggedProfileId(null)
    setDragOverProfileId(null)
    setDragDropPosition(null)
    setProfileTouchDragPreview(null)
    profileTouchDragRef.current = null
  }

  const moveProfileToDropTarget = (sourceId: string, targetId: string, position: 'before' | 'after' | null) => {
    if (presetConfigOnly || !sourceId || sourceId === targetId) return

    const sourceIndex = draft.profiles.findIndex((p) => p.id === sourceId)
    const targetIndex = draft.profiles.findIndex((p) => p.id === targetId)
    if (sourceIndex < 0 || targetIndex < 0) return

    const newProfiles = [...draft.profiles]
    const [removed] = newProfiles.splice(sourceIndex, 1)

    let newTargetIndex = targetIndex
    if (position === 'after') newTargetIndex++
    if (sourceIndex < targetIndex) newTargetIndex--

    newProfiles.splice(newTargetIndex, 0, removed)

    const nextDraft = normalizeSettings({ ...draft, profiles: newProfiles })
    commitSettings(nextDraft)
  }

  const handleProfileDrop = (e: React.DragEvent, targetId: string) => {
    e.preventDefault()
    moveProfileToDropTarget(e.dataTransfer.getData('text/plain'), targetId, dragDropPosition)
    handleProfileDragEnd()
  }

  const handleProfileTouchStart = (e: React.TouchEvent, profile: ApiProfile) => {
    if (presetConfigOnly) return
    if (!(e.target as HTMLElement).closest('[data-drag-handle]')) return
    const touch = e.touches[0]
    const rect = e.currentTarget.getBoundingClientRect()

    e.preventDefault()
    e.stopPropagation()
    profileTouchDragRef.current = { id: profile.id, startX: touch.clientX, startY: touch.clientY, moved: false }
    setDraggedProfileId(profile.id)
    setProfileTouchDragPreview({
      label: profileDisplayName(profile),
      providerLabel: getGalleryChannel(profile.id)?.baseUrl ?? getApiProviderLabel(draft, profile.provider),
      x: touch.clientX,
      y: touch.clientY,
      width: rect.width,
      height: rect.height,
      offsetX: touch.clientX - rect.left,
      offsetY: touch.clientY - rect.top,
    })
  }

  const handleProfileTouchMove = (e: React.TouchEvent) => {
    const drag = profileTouchDragRef.current
    if (!drag) return
    const touch = e.touches[0]

    if (!drag.moved) {
      if (Math.abs(touch.clientX - drag.startX) > 5 || Math.abs(touch.clientY - drag.startY) > 5) {
        drag.moved = true
      } else {
        return
      }
    }

    e.preventDefault()
    setProfileTouchDragPreview((current) => current ? { ...current, x: touch.clientX, y: touch.clientY } : current)

    const el = document.elementFromPoint(touch.clientX, touch.clientY)
    const targetElement = el?.closest('[data-profile-id]') as HTMLElement | null
    if (!targetElement) return

    const targetId = targetElement.getAttribute('data-profile-id')
    if (!targetId) return

    const rect = targetElement.getBoundingClientRect()
    const position = touch.clientY >= rect.top + rect.height / 2 ? 'after' : 'before'
    setDragOverProfileId(targetId)
    setDragDropPosition(position)

    const scrollContainer = targetElement.closest('.custom-scrollbar') as HTMLElement | null
    if (scrollContainer) {
      const containerRect = scrollContainer.getBoundingClientRect()
      const scrollThreshold = 30
      if (touch.clientY < containerRect.top + scrollThreshold) {
        scrollContainer.scrollTop -= 10
      } else if (touch.clientY > containerRect.bottom - scrollThreshold) {
        scrollContainer.scrollTop += 10
      }
    }
  }

  const handleProfileTouchEnd = (e: React.TouchEvent) => {
    const drag = profileTouchDragRef.current
    if (!drag) return
    if (drag.moved && dragOverProfileId && dragOverProfileId !== drag.id) {
      e.preventDefault()
      moveProfileToDropTarget(drag.id, dragOverProfileId, dragDropPosition)
    }
    handleProfileDragEnd()
  }

  const deleteProfile = (id: string) => {
    if (getApiProfileDeleteBlock(draft, id)) return
    if (id === reusedTaskApiProfileId) setReusedTaskApiProfile(null)
    if (presetProfileIds.has(id)) dismissPresetProfile(id)
    commitSettings(removeApiProfile(draft, id))
  }

  const handleProviderReorder = (sourceValue: string | number, targetValue: string | number, position: 'before' | 'after' | null) => {
    const currentOrder = providerOptions.filter((option) => option.value !== ADD_CUSTOM_PROVIDER_VALUE).map((option) => String(option.value))
    const sourceIndex = currentOrder.indexOf(String(sourceValue))
    const targetIndex = currentOrder.indexOf(String(targetValue))
    if (sourceIndex < 0 || targetIndex < 0) return

    const newOrder = [...currentOrder]
    const [removed] = newOrder.splice(sourceIndex, 1)

    let newTargetIndex = targetIndex
    if (position === 'after') newTargetIndex++
    if (sourceIndex < targetIndex) newTargetIndex--

    newOrder.splice(newTargetIndex, 0, removed)

    const nextDraft = normalizeSettings({ ...draft, providerOrder: newOrder })
    commitSettings(nextDraft)
  }

  const handleProviderTypeChange = (value: string | number) => {
    if (presetConfigOnly || activeProfileLocked) return
    if (value === ADD_CUSTOM_PROVIDER_VALUE) {
      setEditingCustomProviderId(null)
      setCustomProviderJson(DEFAULT_CUSTOM_PROVIDER_JSON.replace('自定义服务商', tr('自定义服务商')))
      setShowCustomProviderImport(true)
      setCustomProviderImportError(null)
      return
    }

    const provider = String(value) as ApiProfile['provider']
    const customProvider = getCustomProviderDefinition(draft, provider) ?? undefined
    updateActiveProfile(switchProfileProtocol(activeProfile, provider, customProvider), true)
  }

  const closeCustomProviderModal = () => {
    setShowCustomProviderImport(false)
    setEditingCustomProviderId(null)
  }

  const buildCustomProviderFromJson = () =>
    buildCustomProvider(JSON.parse(customProviderJson), draft.customProviders, editingCustomProviderId)

  function openEditCustomProvider(provider: CustomProviderDefinition) {
    if (presetConfigOnly || isPresetProviderLocked(provider.id)) return
    setEditingCustomProviderId(provider.id)
    setCustomProviderJson(JSON.stringify({
      name: provider.name,
      submit: provider.submit,
      editSubmit: provider.editSubmit,
      poll: provider.poll,
      modelOverrides: provider.modelOverrides,
    }, null, 2))
    setShowCustomProviderImport(true)
    setCustomProviderImportError(null)
  }

  const saveCustomProvider = () => {
    if (presetConfigOnly || (editingCustomProviderId && isPresetProviderLocked(editingCustomProviderId))) return
    try {
      const customProvider = buildCustomProviderFromJson()
      if (editingCustomProviderId) {
        const nextDraft = normalizeSettings({
          ...draft,
          customProviders: draft.customProviders.map((provider) =>
            provider.id === editingCustomProviderId ? customProvider : provider,
          ),
        })
        commitSettings(nextDraft)
        setShowCustomProviderImport(false)
        setEditingCustomProviderId(null)
        setCustomProviderImportError(null)
        showToast(tr('服务商配置已更新'), 'success')
        return
      }

      const nextProfile = switchApiProfileProvider(activeProfile, customProvider.id, customProvider)
      const nextDraft = normalizeSettings({
        ...draft,
        customProviders: [...draft.customProviders, customProvider],
        profiles: draft.profiles.map((profile) => profile.id === activeProfile.id ? nextProfile : profile),
      })
      restorePresetProvider(customProvider.id)
      commitSettings(nextDraft)
      setShowCustomProviderImport(false)
      setEditingCustomProviderId(null)
      setCustomProviderImportError(null)
    } catch (err) {
      setCustomProviderImportError(err instanceof Error ? err.message : String(err))
    }
  }

  function confirmDeleteCustomProvider(provider: CustomProviderDefinition) {
    if (presetConfigOnly || isPresetProviderDeletionPrevented(provider.id, draft.profiles)) return
    setConfirmDialog({
      title: '删除服务商',
      message: `确定要删除自定义服务商「${provider.name}」吗？正在使用它的配置会切回 OpenAI 兼容接口。`,
      action: () => deleteCustomProvider(provider),
    })
  }

  function deleteCustomProvider(provider: CustomProviderDefinition) {
    if (getCustomProviderDeleteBlock(draft, provider.id)) return
    if (isPresetProvider(provider.id)) dismissPresetProvider(provider.id)
    commitSettings(removeCustomProvider(draft, provider.id))
    showToast(tr('服务商已删除'), 'success')
  }

  const copyCustomProviderLlmPrompt = async () => {
    try {
      await copyTextToClipboard(customProviderPrompt())
      showToast(tr('LLM 生成提示词已复制'), 'success')
    } catch (err) {
      showToast(getClipboardFailureMessage(tr('复制 LLM 生成提示词失败'), err), 'error')
    }
  }

  const handleCustomProviderJsonPaste = async () => {
    setIsImportingJson(true)
    try {
      // 客户端中 navigator.clipboard.readText 会弹出 WebView2 的剪贴板权限框，改由插件读取；剪贴板为空或不是文本时插件抛英文错误，按空处理
      const text = isTauri ? await readText().catch(() => '') : await navigator.clipboard.readText()
      if (!text.trim()) {
        throw new Error(tr('剪贴板为空'))
      }
      const imported = importCustomProviderSettingsFromJson(text, draft.customProviders)
      if (imported.profiles.length > 0) {
        const previousProfileIds = new Set(draft.profiles.map((profile) => profile.id))
        const mergedDraft = mergeImportedSettings(draft, imported)
        const importedProfile = getImportedProfileFromMergedSettings(mergedDraft, previousProfileIds, imported)
        const importedProfileAlreadyExisted = previousProfileIds.has(importedProfile.id)
        const shouldReplaceActiveProfile = !editingCustomProviderId && isPristineNewOpenAIProfile(activeProfile) && !importedProfileAlreadyExisted
        const switchedToExistingProfile = !shouldReplaceActiveProfile && importedProfileAlreadyExisted
        const nextDraft = shouldReplaceActiveProfile
          ? normalizeSettings({
              ...mergedDraft,
              profiles: mergedDraft.profiles.filter((profile) => profile.id !== activeProfile.id),
              activeProfileId: importedProfile.id,
            })
          : normalizeSettings({
              ...mergedDraft,
              activeProfileId: importedProfile.id,
            })
        for (const provider of imported.customProviders) restorePresetProvider(provider.id)
        setDraft(nextDraft)
        setSettings(nextDraft)
        setTimeoutInput(String(getActiveApiProfile(nextDraft).timeout))
        setShowCustomProviderImport(false)
        setEditingCustomProviderId(null)
        setCustomProviderImportError(null)
        showToast(shouldReplaceActiveProfile ? tr('已覆盖当前空配置') : switchedToExistingProfile ? tr('已存在相同配置，已切换到已有配置') : tr('JSON 配置已导入并切换'), 'success')
        return
      }

      const provider = imported.customProviders[0]
      setCustomProviderJson(JSON.stringify({
        name: provider.name,
        submit: provider.submit,
        editSubmit: provider.editSubmit,
        poll: provider.poll,
      }, null, 2))
      setCustomProviderImportError(null)
      showToast(tr('JSON 配置已导入'), 'success')
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      setCustomProviderImportError(null)
      if (err instanceof Error && err.name === 'NotAllowedError') {
        showToast(tr('无法读取剪贴板，请允许浏览器访问剪贴板，或直接粘贴到输入框中'), 'error')
      } else {
        showToast(msg, 'error')
      }
    } finally {
      setIsImportingJson(false)
    }
  }

  return (
        <div
          data-no-drag-select
          className="fixed inset-0 z-[70] flex items-center justify-center p-4"
          onPointerDownCapture={blockDataTransferInteraction}
          onClickCapture={(e) => {
            blockDataTransferClick(e)
            if (e.defaultPrevented || !(e.target instanceof Element)) return
            if (e.target.closest('input, textarea, select, button, a, [contenteditable="true"], [role="button"]')) return
            const control = e.target.closest('label')?.control
            if (control instanceof HTMLTextAreaElement || (control instanceof HTMLInputElement && !['checkbox', 'radio'].includes(control.type))) {
              e.preventDefault()
            }
            if (document.activeElement instanceof HTMLInputElement || document.activeElement instanceof HTMLTextAreaElement) {
              document.activeElement.blur()
            }
          }}
          onContextMenuCapture={blockDataTransferInteraction}
        >
      <div
        className="absolute inset-0 bg-black/30 backdrop-blur-sm animate-overlay-in"
        onClick={handleClose}
      />
      <div
        ref={settingsScrollBoundaryRef}
        className="window-safe-dialog relative z-10 w-full max-w-3xl rounded-3xl border border-white/50 bg-white/95 shadow-2xl ring-1 ring-black/5 animate-modal-in dark:border-white/[0.08] dark:bg-gray-900/95 dark:ring-white/10 flex h-[85vh] sm:h-[600px] flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="settings-heading grid shrink-0 grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 border-b border-gray-100 px-3 py-4 sm:px-5 dark:border-white/[0.08]">
          <h3 className="flex min-w-0 items-center gap-2 text-base font-bold text-gray-800 min-[420px]:text-lg dark:text-gray-100">
            <svg aria-hidden="true" className="hidden h-5 w-5 shrink-0 text-blue-500 min-[420px]:block" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
            </svg>
            {tr('设置')}
          </h3>
          {apiTab && <WorkspaceSwitch agent={activeTab === 'agent'} label={tr('API 配置工作区')} onChange={(agent) => setActiveTab(agent ? 'agent' : 'api')} />}
          <div className="col-start-3 flex items-center justify-self-end gap-2 sm:gap-3">
            <button type="button" aria-label={tr('第三方许可')} className="text-xs text-gray-500 hover:underline dark:text-gray-400" onClick={() => setShowFontLicenses(true)}>
              <span className="hidden sm:inline">{tr('第三方许可')}</span><HelpCircleIcon className="h-4 w-4 sm:hidden" />
            </button>
            <button
              onClick={handleClose}
              className="rounded-full p-1 text-gray-400 transition hover:bg-gray-100 hover:text-gray-600 dark:hover:bg-white/[0.06] dark:hover:text-gray-200"
              aria-label={tr('关闭')}
            >
              <CloseIcon className="h-5 w-5" />
            </button>
          </div>
        </div>

        <div className="flex flex-1 min-h-0 flex-col sm:flex-row">
          {/* Sidebar */}
          <div className="w-full sm:w-48 shrink-0 flex flex-col border-b sm:border-b-0 sm:border-r border-gray-100 dark:border-white/[0.08] bg-gray-50/50 dark:bg-white/[0.02]">
            <nav className="flex-1 overflow-x-auto sm:overflow-y-auto custom-scrollbar p-3 space-x-1 sm:space-x-0 sm:space-y-1 flex sm:flex-col">
              <button
                onClick={() => setActiveTab(lastApiTab.current)}
                className={`whitespace-nowrap flex-shrink-0 flex items-center gap-2.5 px-3 py-2.5 text-sm rounded-xl transition-colors ${apiTab ? 'bg-white dark:bg-white/[0.08] shadow-sm text-blue-600 dark:text-blue-400 font-medium' : 'text-gray-600 dark:text-gray-400 hover:bg-gray-100/80 dark:hover:bg-white/[0.04]'}`}
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 7a2 2 0 012 2m4 0a6 6 0 01-7.743 5.743L11 17H9v2H7v2H4a1 1 0 01-1-1v-2.586a1 1 0 01.293-.707l5.964-5.964A6 6 0 1121 9z" />
                </svg>
                {tr('API 配置')}
              </button>
              <button
                onClick={() => setActiveTab('general')}
                className={`whitespace-nowrap flex-shrink-0 flex items-center gap-2.5 px-3 py-2.5 text-sm rounded-xl transition-colors ${activeTab === 'general' ? 'bg-white dark:bg-white/[0.08] shadow-sm text-blue-600 dark:text-blue-400 font-medium' : 'text-gray-600 dark:text-gray-400 hover:bg-gray-100/80 dark:hover:bg-white/[0.04]'}`}
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6v6l4 2m6-2a10 10 0 11-20 0 10 10 0 0120 0z" />
                </svg>
                {tr('习惯配置')}
              </button>
              <button
                onClick={() => setActiveTab('appearance')}
                className={`whitespace-nowrap flex-shrink-0 flex items-center gap-2.5 px-3 py-2.5 text-sm rounded-xl transition-colors ${activeTab === 'appearance' ? 'bg-white dark:bg-white/[0.08] shadow-sm text-blue-600 dark:text-blue-400 font-medium' : 'text-gray-600 dark:text-gray-400 hover:bg-gray-100/80 dark:hover:bg-white/[0.04]'}`}
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 21a4 4 0 01-4-4V5a2 2 0 012-2h4a2 2 0 012 2v12a4 4 0 01-4 4zm0 0h12a2 2 0 002-2v-4a2 2 0 00-2-2h-2.343M11 7.343l1.657-1.657a2 2 0 012.828 0l2.829 2.829a2 2 0 010 2.828l-8.486 8.485M7 17h.01" />
                </svg>
                {tr('外观配置')}
              </button>
              <button
                onClick={() => setActiveTab('data')}
                className={`whitespace-nowrap flex-shrink-0 flex items-center gap-2.5 px-3 py-2.5 text-sm rounded-xl transition-colors ${activeTab === 'data' ? 'bg-white dark:bg-white/[0.08] shadow-sm text-blue-600 dark:text-blue-400 font-medium' : 'text-gray-600 dark:text-gray-400 hover:bg-gray-100/80 dark:hover:bg-white/[0.04]'}`}
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 7v10c0 2.21 3.582 4 8 4s8-1.79 8-4V7M4 7c0 2.21 3.582 4 8 4s8-1.79 8-4M4 7c0-2.21 3.582-4 8-4s8 1.79 8 4" />
                </svg>
                {tr('数据管理')}
              </button>
            </nav>
          </div>

          {/* Content */}
          <div className="flex-1 flex flex-col min-w-0 min-h-0 bg-transparent relative overflow-hidden">
            <div
              ref={tabScrollRef}
              onScroll={(e) => { tabScrollTopsRef.current[activeTab] = e.currentTarget.scrollTop }}
              className="flex-1 overflow-y-auto overscroll-contain custom-scrollbar p-5 [scrollbar-gutter:stable_both-edges] sm:p-6"
            >
            {activeTab === 'agent' && <AgentApiSettings api={draft.agentApi} profiles={visibleProfiles} update={(patch, save) => {
              const agentApi = { ...draft.agentApi, ...patch }
              if (save) setSettings({ agentApi })
              setDraft((current) => ({ ...current, agentApi }))
            }} />}
            {activeTab === 'general' && (
              <GeneralSettingsTab
                draft={draft}
                zipDownloadRouteSummary={zipDownloadRouteSummary}
                commitSettings={commitSettings}
                onOpenZipDownloadRouteManager={() => setShowZipDownloadRouteManager(true)}
                toggleTaskCompletionNotification={toggleTaskCompletionNotification}
              />
            )}

            {activeTab === 'appearance' && <AppearanceSettingsTab draft={draft} commitSettings={commitSettings} />}

            {activeTab === 'api' && (
              <div className="space-y-4">
                <div>
                  <div className="mb-1.5 flex items-center gap-1.5">
                    <span className="block text-sm text-gray-600 dark:text-gray-300">{tr('服务商渠道')}</span>
                    <span className="relative inline-flex">
                      <button
                        type="button"
                        onClick={() => confirmCopyProfileImportUrl(activeProfile)}
                        onMouseEnter={() => setProfileImportUrlTooltipVisible(true)}
                        onMouseLeave={() => setProfileImportUrlTooltipVisible(false)}
                        onFocus={() => setProfileImportUrlTooltipVisible(true)}
                        onBlur={() => setProfileImportUrlTooltipVisible(false)}
                        onTouchStart={() => {
                          clearProfileImportUrlTooltipTimer()
                          profileImportUrlTooltipTimerRef.current = window.setTimeout(() => {
                            setProfileImportUrlTooltipVisible(true)
                            profileImportUrlTooltipTimerRef.current = null
                          }, 450)
                        }}
                        onTouchEnd={clearProfileImportUrlTooltipTimer}
                        onTouchCancel={clearProfileImportUrlTooltipTimer}
                        className="flex h-5 w-5 items-center justify-center rounded-md text-gray-400 transition hover:bg-gray-100 hover:text-gray-600 dark:hover:bg-white/[0.08] dark:hover:text-gray-200"
                        aria-label={tr('复制导入配置「{0}」的 URL', profileDisplayName(activeProfile))}
                      >
                        <LinkIcon className="h-3.5 w-3.5" />
                      </button>
                      <ViewportTooltip visible={profileImportUrlTooltipVisible} className="whitespace-nowrap">
                        {tr('复制导入 URL')}
                      </ViewportTooltip>
                    </span>
                    {!presetConfigOnly && <span className="relative inline-flex">
                      <button
                        type="button"
                        onClick={duplicateActiveProfile}
                        onMouseEnter={() => setDuplicateProfileTooltipVisible(true)}
                        onMouseLeave={() => setDuplicateProfileTooltipVisible(false)}
                        onFocus={() => setDuplicateProfileTooltipVisible(true)}
                        onBlur={() => setDuplicateProfileTooltipVisible(false)}
                        onTouchStart={() => {
                          clearDuplicateProfileTooltipTimer()
                          duplicateProfileTooltipTimerRef.current = window.setTimeout(() => {
                            setDuplicateProfileTooltipVisible(true)
                            duplicateProfileTooltipTimerRef.current = null
                          }, 450)
                        }}
                        onTouchEnd={clearDuplicateProfileTooltipTimer}
                        onTouchCancel={clearDuplicateProfileTooltipTimer}
                        className="flex h-5 w-5 items-center justify-center rounded-md text-gray-400 transition hover:bg-gray-100 hover:text-gray-600 dark:hover:bg-white/[0.08] dark:hover:text-gray-200"
                        aria-label={tr('复制一份配置「{0}」', profileDisplayName(activeProfile))}
                      >
                        <CopyIcon className="h-3.5 w-3.5" />
                      </button>
                      <ViewportTooltip visible={duplicateProfileTooltipVisible} className="whitespace-nowrap">
                        {tr('复制当前配置')}
                      </ViewportTooltip>
                    </span>}
                    {!presetConfigOnly && (
                      <button type="button" onClick={createNewProfile} className="ml-auto rounded-md px-2 py-1 text-xs font-medium text-blue-600 hover:bg-blue-50 dark:text-blue-400 dark:hover:bg-blue-500/10">
                        {tr('创建自定义配置')}
                      </button>
                    )}
                  </div>
                  <div ref={profileMenuRef} className="relative">
                    <button
                      ref={profileMenuTriggerRef}
                      type="button"
                      onClick={() => {
                        if (profileMenuDisabled) return
                        if (!showProfileMenu) updateProfileMenuMaxHeight()
                        setShowProfileMenu(!showProfileMenu)
                      }}
                      disabled={profileMenuDisabled}
                      className={`flex w-full min-w-0 items-center justify-between gap-2 rounded-xl border border-transparent bg-black/[0.04] px-3 py-2 text-sm text-gray-700 outline-none transition dark:bg-white/[0.06] dark:text-gray-200 ${profileMenuDisabled ? 'cursor-not-allowed opacity-70' : 'hover:bg-gray-50 dark:hover:bg-white/[0.1]'}`}
                      title={profileDisplayName(activeProfile)}
                      aria-haspopup="true"
                      aria-expanded={showProfileMenu}
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <span className="min-w-0 truncate"><BrandLabel text={profileDisplayName(activeProfile)} /></span>
                        <span className="min-w-0 truncate text-xs text-gray-500 dark:text-gray-400">
                          {activeChannel?.baseUrl ?? getApiProviderLabel(draft, activeProfile.provider)}
                        </span>
                      </span>
                      <ChevronDownIcon className={`w-3.5 h-3.5 flex-shrink-0 text-gray-400 dark:text-gray-500 transition-transform duration-200 ${showProfileMenu ? 'rotate-180' : ''}`} />
                    </button>
                    
                    {showProfileMenu && !profileMenuDisabled && (
                      <>
                        <div className={`absolute right-0 top-full z-50 mt-1.5 w-full animate-dropdown-down ${DROPDOWN_PANEL_CLASS}`} style={{ maxHeight: profileMenuMaxHeight }}>
                          <div className={DROPDOWN_SCROLL_CLASS}>
                            <div>
                              {visibleProfiles.map((profile) => {
                                const isDefaultProfile = profile.id === defaultProfileId
                                const isPresetProfile = presetProfileIds.has(profile.id)
                                return (
                                  <div
                                    key={profile.id}
                                    data-profile-id={profile.id}
                                    title={profileDisplayName(profile)}
                                    draggable={!presetConfigOnly}
                                    onDragStart={(e) => handleProfileDragStart(e, profile.id)}
                                    onDragOver={(e) => handleProfileDragOver(e, profile.id)}
                                    onDrop={(e) => handleProfileDrop(e, profile.id)}
                                    onDragEnd={handleProfileDragEnd}
                                    onTouchStart={(e) => handleProfileTouchStart(e, profile)}
                                    onTouchMove={handleProfileTouchMove}
                                    onTouchEnd={handleProfileTouchEnd}
                                    onTouchCancel={handleProfileDragEnd}
                                    onClick={(e) => {
                                      // 点击拖拽柄时不切换配置。
                                      if ((e.target as HTMLElement).closest('[data-drag-handle]')) return
                                      e.preventDefault()
                                      switchProfile(profile.id)
                                    }}
                                    className={`relative group flex w-full cursor-pointer items-center justify-between px-3 py-2 text-left text-xs transition-colors ${draggedProfileId === profile.id ? 'opacity-40 bg-gray-100 dark:bg-white/[0.04]' : profile.id === activeProfile.id ? 'bg-black/[0.05] font-medium text-blue-600 dark:bg-white/[0.08] dark:text-blue-400' : 'text-gray-700 hover:bg-gray-50 dark:text-gray-300 dark:hover:bg-white/[0.06]'}`}
                                  >
                                  {dragOverProfileId === profile.id && dragDropPosition === 'before' && draggedProfileId !== profile.id && (
                                    <div className="absolute -top-[1px] left-0 right-0 h-[2px] bg-blue-500 rounded-full z-40 shadow-sm pointer-events-none" />
                                  )}
                                  {dragOverProfileId === profile.id && dragDropPosition === 'after' && draggedProfileId !== profile.id && (
                                    <div className="absolute -bottom-[1px] left-0 right-0 h-[2px] bg-blue-500 rounded-full z-40 shadow-sm pointer-events-none" />
                                  )}
                                  <div className="flex min-w-0 flex-1 items-center gap-2 pr-2">
                                    {!presetConfigOnly && (
                                      <div
                                        data-drag-handle
                                        className="flex cursor-grab active:cursor-grabbing items-center justify-center text-gray-400 opacity-60 transition-opacity hover:opacity-100 dark:text-gray-500"
                                        style={{ touchAction: 'none' }}
                                        title={tr('拖拽排序')}
                                      >
                                        <DragHandleIcon className="h-3.5 w-3.5" />
                                      </div>
                                    )}
                                    <span className="min-w-0 truncate"><BrandLabel text={profileDisplayName(profile)} /></span>
                                    <span className="min-w-0 truncate text-xs text-gray-500 dark:text-gray-400">
                                      {getGalleryChannel(profile.id)?.baseUrl ?? getApiProviderLabel(draft, profile.provider)}
                                    </span>
                                  </div>
                                  
                                  <div className="flex shrink-0 items-center gap-1">
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.preventDefault()
                                        e.stopPropagation()
                                        confirmCopyProfileImportUrl(profile)
                                      }}
                                      className="flex h-5 w-5 shrink-0 items-center justify-center rounded text-gray-400 opacity-60 transition-all hover:bg-gray-100 hover:text-gray-600 hover:opacity-100 dark:hover:bg-white/[0.08] dark:hover:text-gray-200"
                                      aria-label={tr('复制导入配置「{0}」的 URL', profileDisplayName(profile))}
                                      title={tr('复制导入 URL')}
                                    >
                                      <LinkIcon className="h-3.5 w-3.5" />
                                    </button>
                                    {!presetConfigOnly && (isDefaultProfile || draft.profiles.length > 1) && (
                                      <TooltipButton
                                        tooltip={isPresetProfile && presetDeletionPrevented ? tr('预置配置不可删除') : tr('删除配置')}
                                        disabled={isPresetProfile && presetDeletionPrevented}
                                        showOnClick={isPresetProfile && presetDeletionPrevented}
                                        stopPropagation
                                        onClick={(e) => {
                                          e.preventDefault()
                                          setConfirmDialog({
                                            title: '删除配置',
                                            message: tr('确定要删除配置「{0}」吗？', profileDisplayName(profile)),
                                            action: () => deleteProfile(profile.id)
                                          })
                                        }}
                                        wrapperClassName="relative flex h-5 w-5 shrink-0"
                                        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded opacity-60 transition-all ${isPresetProfile && presetDeletionPrevented ? 'cursor-not-allowed text-gray-300 dark:text-gray-600' : 'text-gray-400 hover:bg-red-500/[0.1] hover:text-red-600 hover:opacity-100 dark:hover:bg-red-500/[0.16]'}`}
                                      >
                                        <TrashIcon className="h-3.5 w-3.5" />
                                      </TooltipButton>
                                    )}
                                  </div>
                                </div>
                                )
                              })}
                            </div>
                          </div>
                        </div>
                      </>
                    )}
                  </div>
                  {activePresetDescription && (
                    <div data-selectable-text className="mt-2.5 flex items-start gap-3 rounded-xl border border-transparent bg-black/[0.04] px-3.5 py-3 text-sm leading-6 text-gray-600 dark:bg-white/[0.06] dark:text-gray-300">
                      <svg className="mt-0.5 h-5 w-5 shrink-0 text-blue-500" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                      </svg>
                      <MarkdownRenderer content={activePresetDescription} className="min-w-0 flex-1" />
                    </div>
                  )}
                </div>

              {!activeChannel && (
              <label className="block">
                <span className="mb-1.5 block text-sm text-gray-600 dark:text-gray-300">{tr('配置名称')}</span>
                <input
                  value={profileDisplayName(activeProfile)}
                  onChange={(e) => updateActiveProfile({ name: e.target.value })}
                  onBlur={() => commitActiveProfilePatch({ name: activeProfile.name })}
                  type="text"
                  disabled={activeProfileLocked}
                  className="w-full rounded-xl border border-transparent bg-black/[0.04] px-3 py-2.5 text-sm text-gray-700 outline-none transition focus:border-blue-300 dark:bg-white/[0.06] dark:text-gray-200 dark:focus:border-blue-500/50"
                />
              </label>
              )}

              {/* 2. 接口协议 */}
              <div className="block">
                <span className="mb-1.5 block text-sm text-gray-600 dark:text-gray-300">{tr('接口协议')}</span>
                <Select
                  value={activeProfile.provider}
                  onChange={handleProviderTypeChange}
                  onReorder={handleProviderReorder}
                  options={activeChannel ? Object.entries(GALLERY_PROTOCOLS).map(([value, label]) => ({ value, label: tr(label) })) : providerOptions}
                  disabled={presetConfigOnly || activeProfileLocked}
                  className="w-full rounded-xl border border-transparent bg-black/[0.04] px-3 py-2.5 text-sm text-gray-700 outline-none transition focus:border-blue-300 dark:bg-white/[0.06] dark:text-gray-200 dark:focus:border-blue-500/50"
                />
              </div>

              {/* 3. API URL */}
              {activeProviderUsesApiUrl && (
                <label className="block">
                  <div className="mb-1.5 flex items-center justify-between">
                    <span className="block text-sm text-gray-600 dark:text-gray-300">API URL</span>
                  </div>
                  <input
                    value={activeProfile.baseUrl}
                    readOnly={Boolean(activeChannel)}
                    onChange={(e) => updateActiveProfile({ baseUrl: e.target.value })}
                    onBlur={(e) => { if (!activeChannel) commitActiveProfilePatch({ baseUrl: e.target.value }) }}
                    type="text"
                    disabled={apiProxyEnabled || activeProfileLocked}
                    placeholder={nativeImageProvider?.baseUrl ?? (activeProfile.provider === 'fal' ? DEFAULT_FAL_BASE_URL : DEFAULT_BASE_URL)}
                    className={`w-full rounded-xl border border-transparent bg-black/[0.04] px-3 py-2.5 text-sm text-gray-700 outline-none transition focus:border-blue-300 dark:bg-white/[0.06] dark:text-gray-200 dark:focus:border-blue-500/50 ${apiProxyEnabled ? 'opacity-50 cursor-not-allowed' : ''}`}
                  />
                  {!activeChannel && <div data-selectable-text className="mt-1.5 min-h-[22px] flex items-center text-xs leading-6 text-gray-500 dark:text-gray-500">
                    {apiProxyEnabled ? (
                      <span className="text-yellow-600 dark:text-yellow-500">{tr('已开启代理，实际请求目标由部署端决定，此处设置被忽略。')}</span>
                    ) : activeProfile.provider === 'fal' ? (
                      <span>{tr('默认使用')} <code className="bg-gray-100 dark:bg-white/[0.06] px-1 py-0.5 rounded">{DEFAULT_FAL_BASE_URL}</code>{tr('；填写自定义地址时将作为 fal.ai 代理 URL。')}</span>
                    ) : activeProfile.provider === 'google' || activeProfile.provider === 'bytedance' ? (
                      <span>{tr('末尾带')} <code className="bg-gray-100 dark:bg-white/[0.06] px-1 py-0.5 rounded">/</code> {tr('时直接使用该地址拼接接口，不补')} <code className="bg-gray-100 dark:bg-white/[0.06] px-1 py-0.5 rounded">{activeProfile.provider === 'bytedance' ? '/v3' : '/v1beta'}</code> {tr('前缀；可通过配置分享链接导入。')}</span>
                    ) : (
                      <span>{tr('末尾带')} <code className="bg-gray-100 dark:bg-white/[0.06] px-1 py-0.5 rounded">/</code> {tr('时直接使用该地址拼接接口，不补')} <code className="bg-gray-100 dark:bg-white/[0.06] px-1 py-0.5 rounded">/v1</code> {tr('前缀；支持通过链接参数导入：')}<code className="bg-gray-100 dark:bg-white/[0.06] px-1 py-0.5 rounded">?apiUrl=</code>{tr('。')}</span>
                    )}
                  </div>}
                </label>
              )}

              {/* 4. API 代理（紧跟 URL） */}
              {!activeChannel && apiProxyAvailable && activeProviderIsOpenAICompatible && !activeCustomProviderAsync && (
                <div className="block">
                  <div className="mb-1.5 flex items-center justify-between">
                    <span className="block text-sm text-gray-600 dark:text-gray-300">{tr('API 代理')}</span>
                    <button
                      type="button"
                      onClick={() => {
                        if (!apiProxyLocked && !activeProfileLocked) updateActiveProfile({ apiProxy: !activeProfile.apiProxy }, true)
                      }}
                      disabled={apiProxyLocked || activeProfileLocked}
                      className={`relative inline-flex h-4 w-7 items-center rounded-full transition-colors ${apiProxyChecked ? 'bg-blue-500' : 'bg-gray-300 dark:bg-gray-600'} ${apiProxyLocked ? 'cursor-not-allowed opacity-70' : ''}`}
                      role="switch"
                      aria-checked={apiProxyChecked}
                      aria-label={tr('API 代理')}
                    >
                      <span className={`inline-block h-3 w-3 transform rounded-full bg-white shadow transition-transform ${apiProxyChecked ? 'translate-x-[14px]' : 'translate-x-[2px]'}`} />
                    </button>
                  </div>
                  <div data-selectable-text className="text-xs text-gray-500 dark:text-gray-500">
                    {apiProxyLocked ? tr('部署端已锁定代理开启，请求经服务器转发到上游 API，上方 URL 设置将失效。') : tr('开启后请求经服务器转发到上游 API，可绕过浏览器跨域限制，上方 URL 设置将失效。')}
                  </div>
                </div>
              )}

              {/* 5. API Key */}
              <div className="block">
                <span className="mb-1.5 block text-sm text-gray-600 dark:text-gray-300">API Key</span>
                <div className="relative">
                  <input
                    value={activeProfile.apiKey}
                    onChange={(e) => updateActiveProfile({ apiKey: e.target.value })}
                    onBlur={(e) => commitActiveProfilePatch({ apiKey: e.target.value })}
                    type={showApiKey ? 'text' : 'password'}
                    placeholder={activeChannel ? 'sk-...' : activeProfile.provider === 'google' ? 'AIza...' : activeProfile.provider === 'xai' ? 'xai-...' : activeProfile.provider === 'fal' ? 'FAL_KEY' : 'sk-...'}
                    className="w-full rounded-xl border border-transparent bg-black/[0.04] px-3 py-2.5 pr-10 text-sm text-gray-700 outline-none transition focus:border-blue-300 dark:bg-white/[0.06] dark:text-gray-200 dark:focus:border-blue-500/50"
                  />
                  <button
                    type="button"
                    onClick={() => setShowApiKey((v) => !v)}
                    className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-gray-400 hover:text-gray-600 transition-colors"
                    tabIndex={-1}
                  >
                    {showApiKey ? (
                      <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24">
                        <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                        <circle cx="12" cy="12" r="3" />
                      </svg>
                    ) : (
                      <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24">
                        <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94" />
                        <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19" />
                        <path d="M14.12 14.12a3 3 0 1 1-4.24-4.24" />
                        <line x1="1" y1="1" x2="23" y2="23" />
                      </svg>
                    )}
                  </button>
                </div>
                <div data-selectable-text className="mt-1.5 text-xs leading-6 text-gray-500 dark:text-gray-500">
                  {tr('支持通过链接参数导入：')}<code className="bg-gray-100 dark:bg-white/[0.06] px-1 py-0.5 rounded">?apiKey=</code>
                </div>
              </div>

              <div className="block">
                <ModelIdInput
                  key={`${activeProfile.id}-${activeProfile.provider}`}
                  id="profile-model-id"
                  label={tr('模型 ID')}
                  value={activeProfile.model}
                  multiple
                  selectedModel={resolvedActiveProfile.model}
                  connection={modelConnection}
                  onChange={(value) => updateActiveProfile({ model: value })}
                  onCommit={(model, selectedModel) => commitActiveProfilePatch(selectedModel ? { model, selectedModel } : { model })}
                  disabled={activeProfileLocked}
                />
                <div data-selectable-text className="mt-1.5 text-xs leading-6 text-gray-500 dark:text-gray-500">
                  {activeProfile.provider === 'fal' ? (
                    <MarkdownRenderer
                      content={tr('支持 [GPT Image](https://fal.ai/explore/search?q=gpt-image)、[Gemini（Nano Banana）](https://fal.ai/explore/search?q=nano-banana)、[Grok](https://fal.ai/explore/search?q=grok-imagine-image) 和 [Seedream 5.5](https://fal.ai/explore/search?q=seedream)，点击模型名称查看相关模型 ID，添加参考图后自动使用编辑接口。')}
                      className="!text-xs !leading-6"
                    />
                  ) : nativeImageProvider ? (
                    <>{tr('图像模型，例如')} <code className="rounded bg-gray-100 px-1 py-0.5 dark:bg-white/[0.06]">{nativeImageProvider.model}</code>{tr('。')}</>
                  ) : activeCustomProvider ? (
                    <>{tr('当前使用')} <code className="rounded bg-gray-100 px-1 py-0.5 dark:bg-white/[0.06]">{activeCustomProvider.name}</code>{tr('。')}</>
                  ) : (
                    <>{tr('支持 GPT Image、Gemini、Grok 和 Seedream 5.5 图像模型，参数随模型切换。')}</>
                  )}
                  {tr('多个模型以逗号分隔，可在首页的模型参数中切换。')}
                  {activeProfile.provider === 'openai' && (
                    <>{tr('支持通过链接参数导入：')}<code className="rounded bg-gray-100 px-1 py-0.5 dark:bg-white/[0.06]">?model=</code>{tr('。')}</>
                  )}
                </div>
              </div>

              {showSvgModel && activeProfile.provider in GALLERY_PROTOCOLS && (
                <fieldset disabled={activeProfileLocked} className="min-w-0">
                  <legend className="mb-1.5 text-sm text-gray-600 dark:text-gray-300">{tr('SVG 生成方式')}</legend>
                  <div className="grid grid-cols-3 gap-0.5 rounded-xl bg-black/[0.045] p-1 dark:bg-white/[0.07]">
                    {(Object.keys(SVG_MODE_LABELS) as SvgMode[]).map((mode) => (
                      <label key={mode} className="relative flex min-w-0">
                        <input type="radio" name={`svg-mode-${activeProfile.id}`} value={mode}
                          checked={svgMode === mode}
                          onChange={() => commitActiveProfilePatch({ svgMode: mode })}
                          className="peer absolute inset-0 h-full w-full cursor-pointer opacity-0 disabled:cursor-not-allowed" />
                        <span className="pointer-events-none flex min-h-9 w-full items-center justify-center rounded-lg px-1 py-1.5 text-center text-xs font-medium leading-tight text-gray-600 transition-colors peer-checked:bg-white peer-checked:text-blue-700 peer-checked:shadow-sm peer-focus-visible:ring-2 peer-focus-visible:ring-blue-500 peer-disabled:opacity-60 dark:text-gray-300 dark:peer-checked:bg-blue-500/20 dark:peer-checked:text-blue-200">
                          {tr(SVG_MODE_LABELS[mode])}
                        </span>
                      </label>
                    ))}
                  </div>
                  <p className="mt-1.5 text-xs leading-6 text-gray-500 dark:text-gray-400">
                    {svgMode === 'native'
                      ? tr('由支持原生 SVG 的图像模型直接返回成品。')
                      : activeProfile.svgMode === 'prompt' ? tr('SVG 编写模型根据提示词和画布尺寸直接绘制，每张图只调用一次编写接口。')
                      : tr('底图和提示词会发给下方的 SVG 编写模型。可在画廊任务详情中对照并下载成品和底图。')}
                  </p>
                </fieldset>
              )}
              {showSvgModel && !(activeProfile.provider in GALLERY_PROTOCOLS && svgMode === 'native') && (
                <div className="space-y-3">
                  <div>
                    <ModelIdInput
                      key={activeProfile.id}
                      id="svg-model-id"
                      label={tr('SVG 编写模型 ID')}
                      value={activeProfile.svgModel ?? ''}
                      connection={svgConnection}
                      onChange={(value) => updateActiveProfile({ svgModel: value })}
                      onCommit={(value) => commitActiveProfilePatch({ svgModel: value.trim() || undefined })}
                      disabled={activeProfileLocked}
                    />
                  </div>
                  {activeProfile.provider in GALLERY_PROTOCOLS && (
                    <div className="space-y-3">
                      <Checkbox label={tr('为 SVG 编写模型单独设置渠道')} checked={Boolean(activeProfile.svgSeparateConnection)}
                        disabled={activeProfileLocked} onChange={(checked) => commitActiveProfilePatch({ svgSeparateConnection: checked || undefined })} />
                      {!activeProfile.svgSeparateConnection && (
                        <p className="text-xs text-gray-500">{activeProfile.svgMode === 'prompt' ? tr('使用当前渠道的地址和 API Key 调用 Chat Completions 文本模型。') : tr('编写模型使用当前图像渠道的地址和 API Key，渠道需支持可读图的 Chat Completions 模型。')}</p>
                      )}
                      {activeProfile.svgSeparateConnection && (
                        <>
                          <p className="text-xs text-gray-500">{activeProfile.svgMode === 'prompt' ? tr('提示词将发送到下方的 Chat Completions 接口。') : tr('生成 SVG 时，底图会发送到这个支持图像输入的 Chat Completions 接口。')}</p>
                          <label className="block text-sm text-gray-600 dark:text-gray-300">SVG Base URL
                            <input className="mt-1.5 w-full rounded-xl bg-black/[0.04] px-3 py-2.5 dark:bg-white/[0.06]" type="url" disabled={activeProfileLocked}
                              value={activeProfile.svgBaseUrl ?? ''} onChange={(e) => updateActiveProfile({ svgBaseUrl: e.target.value })}
                              onBlur={(e) => commitActiveProfilePatch({ svgBaseUrl: e.target.value.trim() })} />
                          </label>
                          <label className="block text-sm text-gray-600 dark:text-gray-300">SVG API Key
                            <input className="mt-1.5 w-full rounded-xl bg-black/[0.04] px-3 py-2.5 dark:bg-white/[0.06]" type="password" autoComplete="off" disabled={activeProfileLocked}
                              value={activeProfile.svgApiKey ?? ''} onChange={(e) => updateActiveProfile({ svgApiKey: e.target.value })}
                              onBlur={(e) => commitActiveProfilePatch({ svgApiKey: e.target.value.trim() })} />
                          </label>
                        </>
                      )}
                    </div>
                  )}
                  {activeProfile.provider !== 'fal' && (
                    <div className="block">
                      <div className="mb-1.5 flex items-center justify-between gap-3">
                        <span className="block text-sm text-gray-600 dark:text-gray-300">{tr('SVG 推理强度')}</span>
                        <div className="w-28 shrink-0">
                          <Select
                            value={activeProfile.svgReasoningEffort ?? ''}
                            onChange={(value) => updateActiveProfile({ svgReasoningEffort: value ? value as ReasoningEffort : undefined }, true)}
                            options={[
                              { label: tr('默认'), value: '' },
                              ...REASONING_EFFORT_VALUES.map((value) => ({ label: value, value })),
                            ]}
                            disabled={activeProfileLocked}
                            className="w-full rounded-xl border border-transparent bg-black/[0.04] px-3 py-1.5 text-xs text-gray-700 outline-none transition focus:border-blue-300 dark:bg-white/[0.06] dark:text-gray-200 dark:focus:border-blue-500/50"
                          />
                        </div>
                      </div>
                      <div data-selectable-text className="text-xs leading-6 text-gray-500 dark:text-gray-500">
                        {tr('SVG 编写模型的思考深度，档位越高耗时越长，有助于完成复杂任务。并非所有模型都支持全部档位，默认使用模型自身设置。')}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* 8. 流式传输 + 中间步骤图像数 */}
              {activeProfile.provider === 'openai' && !activeImageFamily && (
                <div className="block space-y-3">
                  <div>
                    <div className="mb-1.5 flex items-center justify-between gap-3">
                      <span className="block text-sm text-gray-600 dark:text-gray-300">{tr('流式传输')}</span>
                      <button
                        type="button"
                        onClick={() => updateActiveProfile({ streamImages: !activeProfile.streamImages }, true)}
                        disabled={activeProfileLocked}
                        className={`relative inline-flex h-4 w-7 items-center rounded-full transition-colors ${activeProfile.streamImages ? 'bg-blue-500' : 'bg-gray-300 dark:bg-gray-600'}`}
                        role="switch"
                        aria-checked={!!activeProfile.streamImages}
                        aria-label={tr('流式传输')}
                      >
                        <span className={`inline-block h-3 w-3 transform rounded-full bg-white shadow transition-transform ${activeProfile.streamImages ? 'translate-x-[14px]' : 'translate-x-[2px]'}`} />
                      </button>
                    </div>
                    <div data-selectable-text className="text-xs text-gray-500 dark:text-gray-500">
                      {tr('开启后可在生成过程中接收预览图。多张图片会拆分为单图请求，GIF 和 SVG 使用普通请求。')}
                    </div>
                  </div>
                  <div className={`block ${activeProfile.streamImages ? '' : 'opacity-60'}`}>
                    <div className="mb-1.5 flex items-center justify-between gap-3">
                      <span className="block text-sm text-gray-600 dark:text-gray-300">{tr('请求中间步骤图像数')}</span>
                      <div className="w-28 shrink-0">
                        <Select
                          value={normalizeStreamPartialImages(activeProfile.streamPartialImages)}
                          onChange={(value) => updateActiveProfile({ streamPartialImages: normalizeStreamPartialImages(value) }, true)}
                          disabled={!activeProfile.streamImages || activeProfileLocked}
                          options={[
                            { label: tr('0，不请求'), value: 0 },
                            { label: tr('1 张'), value: 1 },
                            { label: tr('2 张'), value: 2 },
                            { label: tr('3 张'), value: 3 },
                          ]}
                          className="w-full rounded-xl border border-transparent bg-black/[0.04] px-3 py-1.5 text-xs text-gray-700 outline-none transition focus:border-blue-300 dark:bg-white/[0.06] dark:text-gray-200 dark:focus:border-blue-500/50"
                        />
                      </div>
                    </div>
                    <div data-selectable-text className="text-xs leading-6 text-gray-500 dark:text-gray-500">
                      {tr('对应')} <code className="rounded bg-gray-100 px-1 py-0.5 dark:bg-white/[0.06]">partial_images</code> {tr('参数（0-3）。建议设为 2 或 3 以避免长时间生成时连接超时断开。实际返回的每张中间图像会产生少量额外计费。设为 0 时不请求中间步骤图像，连接可能因无数据传输而被断开。')}
                    </div>
                  </div>
                </div>
              )}

              {/* 9. 透明背景实现方式 */}
              <div className="block">
                <div className="mb-1.5 flex items-center justify-between gap-3">
                  <span className="block text-sm text-gray-600 dark:text-gray-300">{tr('透明背景实现方式')}</span>
                  <div className="w-28 shrink-0">
                    <Select
                      value={resolvedActiveProfile.transparentBackgroundMethod}
                      onChange={(value) => updateActiveProfile({ transparentBackgroundMethod: value as ApiProfile['transparentBackgroundMethod'] }, true)}
                      options={[
                        { label: tr('API 原生'), value: 'api' },
                        { label: tr('本地后处理'), value: 'local' },
                      ]}
                      disabled={activeProfileLocked || !activeCustomProviderSupportsNativeTransparentBackground}
                      className="w-full rounded-xl border border-transparent bg-black/[0.04] px-3 py-1.5 text-xs text-gray-700 outline-none transition focus:border-blue-300 dark:bg-white/[0.06] dark:text-gray-200 dark:focus:border-blue-500/50"
                    />
                  </div>
                </div>
                <div data-selectable-text className="text-xs leading-6 text-gray-500 dark:text-gray-500">
                  {activeCustomProviderSupportsNativeTransparentBackground
                    ? tr('API 原生会请求接口直接生成透明背景，需当前接口支持；本地后处理会生成纯色背景并在{0}去除。', isTauri ? tr('本地') : tr('浏览器中'))
                    : activeImageFamily ? tr('当前图像模型使用本地后处理生成透明背景。') : <>{tr('当前自定义服务商 Manifest 未映射')} <code className="rounded bg-gray-100 px-1 py-0.5 dark:bg-white/[0.06]">$params.background</code>{tr('，无法使用 API 原生透明背景。')}</>}
                </div>
              </div>

              {/* 10. 返回 Base64 图片数据 */}
              {(activeProviderIsOpenAICompatible || activeProfile.provider === 'xai' || activeProfile.provider === 'bytedance') && (
                <div className="block">
                  <div className="mb-1.5 flex items-center justify-between">
                    <span className="block text-sm text-gray-600 dark:text-gray-300">{tr('返回 Base64 图片数据')}</span>
                    <button
                      type="button"
                      onClick={() => updateActiveProfile({ responseFormatB64Json: !shouldReturnBase64(activeProfile) }, true)}
                      disabled={activeProfileLocked}
                      className={`relative inline-flex h-4 w-7 items-center rounded-full transition-colors ${shouldReturnBase64(activeProfile) ? 'bg-blue-500' : 'bg-gray-300 dark:bg-gray-600'}`}
                      role="switch"
                      aria-checked={shouldReturnBase64(activeProfile)}
                      aria-label={tr('返回 Base64 图片数据')}
                    >
                      <span className={`inline-block h-3 w-3 transform rounded-full bg-white shadow transition-transform ${shouldReturnBase64(activeProfile) ? 'translate-x-[14px]' : 'translate-x-[2px]'}`} />
                    </button>
                  </div>
                  <div data-selectable-text className="text-xs leading-6 text-gray-500 dark:text-gray-500">
                    {tr('开启后在请求体中追加')} <code className="bg-gray-100 dark:bg-white/[0.06] px-1 py-0.5 rounded">response_format: b64_json</code>{tr('，使接口直接返回 Base64 编码的图片数据而非 URL。')}{!isTauri && tr('由于跨域限制，网页版使用 xAI、字节跳动官方 API URL 时默认开启，手动设置后不随地址变化。')}{tr('并非所有服务商和网关都支持此功能。')}
                  </div>
                </div>
              )}

              {/* 11. Codex CLI 兼容模式 */}
              {activeProviderIsOpenAICompatible && !activeImageFamily && (
                <div className="block">
                  <div className="mb-1.5 flex items-center justify-between">
                    <span className="block text-sm text-gray-600 dark:text-gray-300">{tr('Codex CLI 兼容模式')}</span>
                    <button
                      type="button"
                      onClick={() => updateActiveProfile({ codexCli: !activeProfile.codexCli }, true)}
                      disabled={activeProfileLocked}
                      className={`relative inline-flex h-4 w-7 items-center rounded-full transition-colors ${activeProfile.codexCli ? 'bg-blue-500' : 'bg-gray-300 dark:bg-gray-600'}`}
                      role="switch"
                      aria-checked={activeProfile.codexCli}
                      aria-label={tr('Codex CLI 兼容模式')}
                    >
                      <span className={`inline-block h-3 w-3 transform rounded-full bg-white shadow transition-transform ${activeProfile.codexCli ? 'translate-x-[14px]' : 'translate-x-[2px]'}`} />
                    </button>
                  </div>
                  <div data-selectable-text className="text-xs leading-6 text-gray-500 dark:text-gray-500">
                    {tr('开启后应用 Codex CLI 实际支持的参数。支持通过链接参数导入：')}<code className="bg-gray-100 dark:bg-white/[0.06] px-1 py-0.5 rounded">codexCli=true</code>{tr('。')}
                  </div>
                </div>
              )}

              {/* 12. 请求超时 */}
              {(activeProviderIsOpenAICompatible || nativeImageProvider) && (
                <label className="block">
                  <span className="mb-1.5 block text-sm text-gray-600 dark:text-gray-300">{tr('请求超时 (秒)')}</span>
                  <input
                    value={timeoutInput}
                    onChange={(e) => setTimeoutInput(e.target.value)}
                    onBlur={commitTimeout}
                    type="number"
                    disabled={activeProfileLocked}
                    min={10}
                    max={600}
                    className="w-full rounded-xl border border-transparent bg-black/[0.04] px-3 py-2.5 text-sm text-gray-700 outline-none transition focus:border-blue-300 dark:bg-white/[0.06] dark:text-gray-200 dark:focus:border-blue-500/50"
                  />
                </label>
              )}
            </div>
            )}
            
            {activeTab === 'data' && (
              <div className="space-y-4">
                <div className="rounded-2xl bg-black/[0.04] p-4 border border-transparent dark:bg-white/[0.06] flex items-start gap-3">
                  <svg className="w-5 h-5 text-blue-500 shrink-0 mt-0.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
                  </svg>
                  <div className="text-[13px] leading-relaxed text-gray-500 dark:text-gray-400">
                    {isTauri
                      ? hasWindowControls ? tr('画廊图片、任务和配置保存在本机，服务商也可能保留副本。使用默认数据目录时，退出应用后移动整个程序文件夹即可带走画廊和设置。') : tr('画廊和配置保存在本机的应用数据目录。换设备前可先导出备份。')
                      : tr('所有的配置、任务和生成的图片均仅保存在您的浏览器本地（除非您使用的服务商存储了它们）。如果您需要清理浏览器站点数据、重置浏览器或使用其他设备，请先导出备份。')}
                  </div>
                </div>

                {isTauri && !isAndroidApp && <StorageInfoSection />}

                <div className="rounded-2xl border border-transparent bg-black/[0.04] p-4 dark:bg-white/[0.06] space-y-4">
                  <div className="flex items-center gap-2 mb-1">
                    <ExportIcon className="w-4 h-4 text-gray-700 dark:text-gray-300" />
                    <h4 className="text-sm font-bold text-gray-800 dark:text-gray-100">{tr('导出数据')}</h4>
                  </div>
                  <p className="text-xs text-gray-500 dark:text-gray-400">{isAndroidApp ? tr('导出时通过系统文件选择器保存。较大的备份会分卷保存。') : isTauri ? tr('受文件大小限制，过大的备份将自动分卷，{0}', draft.saveLocationMode === 'default' ? tr('全部分卷保存到默认保存地址') : tr('导出时选择一个文件夹保存全部分卷')) : tr('受浏览器文件大小限制，过大的备份将自动分卷导出，请允许浏览器下载多个文件')}</p>
                  <div className="flex flex-wrap gap-x-6 gap-y-3">
                    <Checkbox
                      checked={exportConfig}
                      onChange={setExportConfig}
                      label={tr('包含配置')}
                    />
                    <Checkbox
                      checked={exportTasks}
                      onChange={setExportTasks}
                      label={tr('包含任务和图片')}
                    />
                  </div>
                  <button
                    onClick={handleExport}
                    disabled={(!exportConfig && !exportTasks) || isExportingData}
                    className="w-full rounded-xl bg-gray-100/80 px-4 py-2.5 text-sm font-medium text-gray-700 transition-all hover:bg-gray-200 hover:text-gray-900 disabled:opacity-50 disabled:hover:bg-gray-100/80 disabled:hover:text-gray-700 dark:bg-white/[0.06] dark:text-gray-300 dark:hover:bg-white/[0.1] dark:hover:text-white dark:disabled:hover:bg-white/[0.06] dark:disabled:hover:text-gray-300 flex items-center justify-center gap-2"
                  >
                    {isExportingData ? (
                      <>
                        <svg className="w-4 h-4 animate-spin" fill="none" viewBox="0 0 24 24">
                          <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                          <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                        </svg>
                        {tr('导出中...')}
                      </>
                    ) : (
                      tr('导出所选数据')
                    )}
                  </button>
                </div>

                <div className="rounded-2xl border border-transparent bg-black/[0.04] p-4 dark:bg-white/[0.06] space-y-4">
                  <div className="flex items-center gap-2 mb-1">
                    <ImportIcon className="w-4 h-4 text-gray-700 dark:text-gray-300" />
                    <h4 className="text-sm font-bold text-gray-800 dark:text-gray-100">{tr('导入数据')}</h4>
                  </div>
                  <p className="text-xs text-gray-500 dark:text-gray-400">{tr('支持一次导入多个普通备份；分卷备份请一次性选中同一批次的全部分卷')}</p>
                  <div className="flex flex-wrap gap-x-6 gap-y-3">
                    {!presetConfigOnly && <Checkbox
                      checked={importConfig}
                      onChange={setImportConfig}
                      label={tr('包含配置')}
                    />}
                    <Checkbox
                      checked={importTasks}
                      onChange={setImportTasks}
                      label={tr('包含任务和图片')}
                    />
                  </div>
                  <button
                    onClick={() => importInputRef.current?.click()}
                    disabled={(!(presetConfigOnly ? false : importConfig) && !importTasks) || isImportingData}
                    className="w-full rounded-xl bg-gray-100/80 px-4 py-2.5 text-sm font-medium text-gray-700 transition-all hover:bg-gray-200 hover:text-gray-900 disabled:opacity-50 disabled:hover:bg-gray-100/80 disabled:hover:text-gray-700 dark:bg-white/[0.06] dark:text-gray-300 dark:hover:bg-white/[0.1] dark:hover:text-white dark:disabled:hover:bg-white/[0.06] dark:disabled:hover:text-gray-300 flex items-center justify-center gap-2"
                  >
                    {isImportingData ? (
                      <>
                        <svg className="w-4 h-4 animate-spin" fill="none" viewBox="0 0 24 24">
                          <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                          <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                        </svg>
                        {tr('导入中...')}
                      </>
                    ) : (
                      tr('从 ZIP 导入所选数据')
                    )}
                  </button>
                  <input
                    ref={importInputRef}
                    type="file"
                    accept=".zip"
                    multiple
                    className="hidden"
                    onChange={handleImport}
                  />
                </div>

                <div className="rounded-2xl bg-red-500/[0.06] p-4 dark:bg-red-500/[0.1] space-y-4">
                  <div className="flex items-center gap-2 mb-1">
                    <TrashIcon className="w-4 h-4 text-red-600 dark:text-red-400/90" />
                    <h4 className="text-sm font-bold text-red-600 dark:text-red-400/90">{tr('清除数据')}</h4>
                  </div>
                  <div className="flex flex-wrap gap-x-6 gap-y-3">
                    <Checkbox
                      checked={clearConfig}
                      onChange={setClearConfig}
                      label={tr('包含配置')}
                      tone="danger"
                    />
                    <Checkbox
                      checked={clearTasks}
                      onChange={setClearTasks}
                      label={tr('包含任务和图片')}
                      tone="danger"
                    />
                  </div>
                  <button
                    onClick={() =>
                      setConfirmDialog({
                        title: '清空所选数据',
                        message: `确定要清空所选的数据吗？此操作不可恢复。`,
                        action: () => handleClearAllData(),
                      })
                    }
                    disabled={!clearConfig && !clearTasks}
                    className="w-full rounded-xl bg-red-500/[0.12] px-4 py-2.5 text-sm font-medium text-red-600 transition-all hover:bg-red-500/[0.18] hover:text-red-700 disabled:opacity-50 disabled:hover:bg-red-500/[0.12] disabled:hover:text-red-600 dark:bg-red-500/[0.18] dark:text-red-400/90 dark:hover:bg-red-500/[0.25] dark:hover:text-red-400 dark:disabled:hover:bg-red-500/[0.18] dark:disabled:hover:text-red-400/90"
                  >
                    {tr('清空所选数据')}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
      </div>

        {showZipDownloadRouteManager && (
          <ZipDownloadRouteModal
            routes={draft.zipDownloadRoutes}
            scrollBoundaryRef={zipDownloadRouteScrollBoundaryRef}
            onSetEnabled={setZipDownloadRouteEnabled}
            onClose={() => setShowZipDownloadRouteManager(false)}
          />
        )}

        {showFontLicenses && (
          <FontLicensesModal
            scrollBoundaryRef={fontLicensesScrollBoundaryRef}
            onClose={() => setShowFontLicenses(false)}
          />
        )}

        {showCustomProviderImport && (
          <CustomProviderModal
            editing={Boolean(editingCustomProviderId)}
            json={customProviderJson}
            error={customProviderImportError && uiMessage(customProviderImportError)}
            isImportingJson={isImportingJson}
            scrollBoundaryRef={customProviderScrollBoundaryRef}
            onClose={closeCustomProviderModal}
            onCopyLlmPrompt={copyCustomProviderLlmPrompt}
            onImportJson={handleCustomProviderJsonPaste}
            onJsonChange={(json) => {
              setCustomProviderJson(json)
              setCustomProviderImportError(null)
            }}
            onSave={saveCustomProvider}
          />
        )}
        {profileTouchDragPreview && createPortal(
          <div
            className="fixed pointer-events-none z-[110] flex items-center justify-between gap-2 rounded-xl bg-white/95 px-3 py-2 text-xs text-gray-700 shadow-xl ring-1 ring-black/5 backdrop-blur-xl dark:bg-gray-900/95 dark:text-gray-300 dark:ring-white/10"
            style={{
              left: profileTouchDragPreview.x - profileTouchDragPreview.offsetX,
              top: profileTouchDragPreview.y - profileTouchDragPreview.offsetY,
              width: profileTouchDragPreview.width,
              minHeight: profileTouchDragPreview.height,
            }}
          >
            <div className="flex min-w-0 flex-1 items-center gap-2 pr-2">
              <DragHandleIcon className="h-3.5 w-3.5 shrink-0 text-gray-400 dark:text-gray-500" />
              <span className="min-w-0 truncate">{profileTouchDragPreview.label}</span>
              <span className="shrink-0 rounded bg-gray-100 px-1.5 py-0.5 text-[10px] text-gray-500 dark:bg-white/[0.08] dark:text-gray-400">
                {profileTouchDragPreview.providerLabel}
              </span>
            </div>
          </div>,
          document.body,
        )}
        {copyImportUrlProfile && (
          <ProfileImportUrlModal
            profile={copyImportUrlProfile}
            options={copyImportUrlOptions}
            onOptionsChange={updateCopyImportUrlOptions}
            onCopy={(includeApiKey) => copyProfileImportUrl(copyImportUrlProfile, { ...copyImportUrlOptions, includeApiKey })}
            onClose={() => setCopyImportUrlProfile(null)}
          />
        )}
    </div>
  )
}
