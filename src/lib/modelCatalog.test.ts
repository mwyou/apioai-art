import { afterEach, describe, expect, it, vi } from 'vitest'
import { fetchModelCatalog } from './modelCatalog'

afterEach(() => vi.unstubAllGlobals())

describe('读取服务商模型', () => {
  it('从配置的地址读取可选 ID，保留服务端顺序并去重', async () => {
    const response = Response.json({ data: [null, { id: 12 }, { id: ' provider/image ' }, { id: 'provider/image' }, { id: 'a,b' }, { id: 'custom-model' }] })
    const fetch = vi.fn().mockResolvedValue(response)
    vi.stubGlobal('fetch', fetch)
    const signal = new AbortController().signal
    await expect(fetchModelCatalog('https://example.test/gateway/v1', ' test-key ', false, signal))
      .resolves.toEqual(['provider/image', 'custom-model'])
    const [url, init] = fetch.mock.calls[0]
    expect(url).toBe('https://example.test/gateway/v1/models')
    expect(init.method).toBe('GET')
    expect(init.headers.get('Authorization')).toBe('Bearer test-key')
    expect(init.signal).toBe(signal)
  })

  it('启用代理时通过同源模型端点请求', async () => {
    const fetch = vi.fn().mockResolvedValue(Response.json({ data: [{ id: 'test-image' }] }))
    vi.stubGlobal('fetch', fetch)
    await fetchModelCatalog('', '', true, new AbortController().signal)
    const [url, init] = fetch.mock.calls[0]
    expect(url).toBe('/api-proxy/models')
    expect(init.headers.has('Authorization')).toBe(false)
  })

  it.each([
    ['https://direct.apioai.com', 'bytedance', 'https://direct.apioai.com/v1/models'],
    ['https://api.apioai.com/v1/', 'google', 'https://api.apioai.com/v1/models'],
    ['https://ark.cn-beijing.volces.com/api/v3', 'bytedance', 'https://ark.cn-beijing.volces.com/api/v3/models'],
    ['https://generativelanguage.googleapis.com', 'google', 'https://generativelanguage.googleapis.com/v1beta/models'],
  ])('%s 使用对应的模型目录、认证和响应格式', async (base, protocol, url) => {
    const google = url.endsWith('/v1beta/models')
    const payload = google ? { models: [{ name: 'models/image-id' }] } : { data: [{ id: 'image-id' }] }
    const fetch = vi.fn().mockResolvedValue(Response.json(payload))
    vi.stubGlobal('fetch', fetch)
    await expect(fetchModelCatalog(base, 'test-key', false, new AbortController().signal, protocol)).resolves.toEqual(['image-id'])
    const [request, init] = fetch.mock.calls[0]
    expect(request).toBe(url)
    expect(init.headers.get('Authorization')).toBe(google ? null : 'Bearer test-key')
    expect(init.headers.get('x-goog-api-key')).toBe(google ? 'test-key' : null)
  })

  it.each([
    [401, {}, '访问权限'],
    [404, {}, '手动填写'],
    [200, {}, '格式'],
    [200, { data: [] }, '未返回可选模型'],
  ])('处理服务商状态 %i 和返回值 %j', async (status, body, message) => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json(body, { status })))
    await expect(fetchModelCatalog('https://example.test', '', false, new AbortController().signal)).rejects.toThrow(message)
  })
})
