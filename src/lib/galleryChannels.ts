import presets from '../../gallery-presets.json'
import type { ApiProfile, SvgMode, TaskParams } from '../types'
import { buildApiUrl, readClientDevProxyConfig, shouldUseApiProxy } from './devProxy'

export const GALLERY_PROTOCOLS = {
  openai: 'GPT Image（OpenAI 兼容）',
  google: 'Gemini（Google）',
  xai: 'Grok（xAI）',
  bytedance: 'Seedream 5.5（字节跳动）',
}

export function galleryProtocol(provider: ApiProfile['provider']) {
  return Object.prototype.hasOwnProperty.call(GALLERY_PROTOCOLS, provider) ? provider : 'openai'
}

export const DEFAULT_SVG_MODE = 'native'

export const SVG_MODE_LABELS: Record<SvgMode, string> = {
  native: '图像模型原生输出',
  reference: '根据底图编写',
  prompt: '仅用提示词编写',
}

export function readSvgMode(mode: unknown, direct?: unknown): SvgMode | undefined {
  if (mode === 'reference' || mode === 'prompt' || mode === 'native') return mode
  if (direct === true || direct === 'true') return 'native'
  if (direct === false || direct === 'false') return 'reference'
}

export function usesSvgWriter(profile: ApiProfile) {
  if (profile.codexCli) return false
  if (profile.provider in GALLERY_PROTOCOLS) return (profile.svgMode ?? DEFAULT_SVG_MODE) !== 'native'
  return Boolean(profile.svgSeparateConnection) && profile.svgMode !== 'native'
}

export function isPromptOnlySvg(profile: ApiProfile, format?: TaskParams['output_format']) {
  return format === 'svg' && profile.svgMode === 'prompt' && usesSvgWriter(profile)
}

export function getSvgWriterConnection(profile: ApiProfile) {
  const separate = profile.svgSeparateConnection
  const base = (separate ? profile.svgBaseUrl : profile.baseUrl)?.trim()
  const key = (separate ? profile.svgApiKey : profile.apiKey)?.trim()
  const model = profile.svgModel?.trim()
  if (!model) return { error: '请填写或选择 SVG 编写模型 ID' } as const
  const proxy = readClientDevProxyConfig()
  const useProxy = !separate && profile.provider === 'openai' && shouldUseApiProxy(profile.apiProxy, proxy)
  if (!useProxy && (!base || !URL.canParse(base) || !['http:', 'https:'].includes(new URL(base).protocol))) {
    return { error: '请填写 SVG 接口的 HTTP 或 HTTPS Base URL' } as const
  }
  if (!key) return { error: separate ? '请填写 SVG API Key' : '缺少 API Key' } as const
  return { url: buildApiUrl(base ?? '', 'chat/completions', proxy, useProxy), key, model } as const
}

export function getGalleryChannel(id?: string) {
  return presets.profiles.find((channel) => channel.id === id)
}

function endpoint(value: string) {
  return value.trim().replace(/\/+$/, '').replace(/\/v1$/, '')
}

export function getGalleryBaseUrl(value: string) {
  const base = endpoint(value)
  return presets.profiles.find((channel) => channel.baseUrl === base)?.baseUrl
}
