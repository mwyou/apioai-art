import { buildApiUrl, readClientDevProxyConfig } from './devProxy'
import { getGalleryBaseUrl } from './galleryChannels'
import { apiFetch } from './platform'
import type { ApiProvider } from '../types'

export async function fetchModelCatalog(baseUrl: string, apiKey: string, useProxy: boolean, signal: AbortSignal, protocol: ApiProvider = 'openai'): Promise<string[]> {
  if (!baseUrl.trim() && !useProxy) throw new Error('请先填写 API URL')
  const galleryBase = getGalleryBaseUrl(baseUrl)
  const google = !galleryBase && protocol === 'google'
  const version = google ? 'v1beta' : !galleryBase && protocol === 'bytedance' ? 'v3' : 'v1'
  const url = buildApiUrl(galleryBase ?? baseUrl, 'models', readClientDevProxyConfig(), useProxy, version)
  if (!useProxy && !/^https?:\/\//i.test(url)) throw new Error('请填写 HTTP 或 HTTPS 的 API URL')

  const headers = new Headers({ Accept: 'application/json' })
  if (apiKey.trim()) {
    if (google) headers.set('x-goog-api-key', apiKey.trim())
    else headers.set('Authorization', `Bearer ${apiKey.trim()}`)
  }
  const response = await apiFetch(url, { method: 'GET', headers, signal })
  if (!response.ok) {
    await response.body?.cancel()
    if (response.status === 401 || response.status === 403) throw new Error(`请检查密钥和模型列表访问权限（HTTP ${response.status}）`)
    if (response.status === 404 || response.status === 405) throw new Error('此地址未提供模型列表，可手动填写模型 ID')
    throw new Error(`读取模型失败（HTTP ${response.status}）`)
  }

  const payload = await response.json()
  const models = google ? payload?.models : payload?.data
  if (!Array.isArray(models)) throw new Error('模型列表格式有误，可手动填写模型 ID')
  const ids = new Set<string>()
  for (const model of models) {
    const name = google ? model?.name : model?.id
    const id = typeof name === 'string' ? (google ? name.replace(/^models\//, '') : name).trim() : ''
    if (id && !/[,，\r\n]/.test(id)) ids.add(id)
  }
  if (!ids.size) throw new Error('服务商未返回可选模型，可手动填写模型 ID')
  return [...ids]
}
