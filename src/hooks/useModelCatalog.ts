import { useLayoutEffect, useRef, useState } from 'react'
import { t as tr } from '../lib/i18n'
import { fetchModelCatalog } from '../lib/modelCatalog'
import type { ApiProvider } from '../types'

export interface ModelCatalogConnection {
  baseUrl: string
  apiKey: string
  useProxy: boolean
  protocol?: ApiProvider
}

type Catalog = { status: 'idle' | 'loading' } | { status: 'ready', ids: string[] } | { status: 'error', message: string }

export function useModelCatalog(connection?: ModelCatalogConnection) {
  const { baseUrl = '', apiKey = '', useProxy = false, protocol = 'openai' } = connection ?? {}
  const [catalog, setCatalog] = useState<Catalog>({ status: 'idle' })
  const pending = useRef<AbortController | null>(null)
  const canLoad = Boolean(baseUrl.trim() || useProxy)

  useLayoutEffect(() => {
    setCatalog({ status: 'idle' })
    return () => {
      pending.current?.abort()
      pending.current = null
    }
  }, [baseUrl, apiKey, useProxy, protocol])

  const readModels = async () => {
    if (!canLoad || pending.current) return
    const request = new AbortController()
    pending.current = request
    setCatalog({ status: 'loading' })
    const timer = window.setTimeout(() => request.abort(), 15000)
    try {
      const ids = await fetchModelCatalog(baseUrl, apiKey, useProxy, request.signal, protocol)
      if (pending.current === request) setCatalog({ status: 'ready', ids })
    } catch (err) {
      if (pending.current !== request) return
      let message = tr('连接失败，请检查 API URL 和网络')
      if (request.signal.aborted) message = tr('读取模型超时，请重试')
      else if (err instanceof SyntaxError) message = tr('服务商未返回 JSON 模型列表，可手动填写模型 ID')
      else if (err instanceof Error && !(err instanceof TypeError)) message = err.message
      setCatalog({ status: 'error', message })
    } finally {
      window.clearTimeout(timer)
      if (pending.current === request) pending.current = null
    }
  }

  return { catalog, canLoad, readModels }
}
