// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { DEFAULT_PARAMS } from '../types'
import { createDefaultOpenAIProfile, normalizeSettings, validateApiProfile } from './apiProfiles'
import { buildSettingsFromUrlParams } from './urlSettings'
import { callImageApi } from './api'
import { createCustomProfileImportUrl, createOpenAIProfileImportUrl } from './profileImportUrl'
import { callSvgWriter } from './svgWriter'

const profile = createDefaultOpenAIProfile({
  id: 'apioai-direct', baseUrl: 'https://direct.apioai.com', apiKey: 'main-test',
  model: 'gpt-image-2.6-flare', svgMode: 'reference', streamImages: false, svgSeparateConnection: true,
  svgModel: 'my-writer', svgBaseUrl: 'https://writer.example/v1', svgApiKey: 'writer-test',
})
const settings = normalizeSettings({ profiles: [profile], activeProfileId: profile.id })
const options = { settings, prompt: 'vector', params: { ...DEFAULT_PARAMS, output_format: 'svg' as const }, inputImageDataUrls: [] }
afterEach(() => vi.restoreAllMocks())

it.each([false, true])('draws from text alone on the selected writer endpoint (separate=%s)', async (separate) => {
  const active = { ...profile, svgMode: 'prompt' as const, svgSeparateConnection: separate, model: '', apiKey: separate ? '' : 'main-test', svgReasoningEffort: 'high' as const }
  const onSvgReferences = vi.fn(async () => {})
  expect(validateApiProfile(active, 'svg')).toBeNull()
  expect(validateApiProfile(active, 'png')).not.toBeNull()
  const fetch = vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
    expect(String(url)).toBe(separate ? 'https://writer.example/v1/chat/completions' : 'https://direct.apioai.com/v1/chat/completions')
    expect(new Headers(init?.headers).get('Authorization')).toBe(separate ? 'Bearer writer-test' : 'Bearer main-test')
    const body = JSON.parse(String(init?.body))
    expect(body).toMatchObject({ model: 'my-writer', reasoning_effort: 'high' })
    expect(body.messages[1]).toEqual({ role: 'user', content: 'vector' })
    expect(body.messages[0].content).toMatch(/3840.*2160/)
    expect(body.messages[0].content).not.toMatch(/reference image/i)
    expect(body.messages[0].content).toContain('transparent')
    return Response.json({ choices: [{ message: { content: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 90"><circle r="4"/></svg>' } }] })
  })
  const result = await callImageApi({
    ...options, settings: normalizeSettings({ profiles: [active], activeProfileId: active.id }),
    params: { ...options.params, n: 2, size: '3840x2160', background: 'transparent' },
    inputImageDataUrls: ['draft image'], maskDataUrl: 'draft mask', markupDataUrl: 'draft markup', onSvgReferences,
  })
  expect(fetch).toHaveBeenCalledTimes(2)
  expect(result.images).toHaveLength(2)
  expect(atob(result.images[0].split(',')[1])).toContain('width="3840"')
  expect(onSvgReferences).not.toHaveBeenCalled()
})

it('round-trips the prompt mode through share links and preserves existing native settings', () => {
  expect(normalizeSettings({ profiles: [{ id: 'old', svgDirectOutput: true }] }).profiles[0].svgMode).toBe('native')
  const url = createOpenAIProfileImportUrl('https://canvas.example', { ...profile, svgMode: 'prompt', svgSeparateConnection: false }, { includeApiKey: false, useNewApiAddress: false, useNewApiKey: false, useNewApiModel: false })
  const imported = buildSettingsFromUrlParams(settings, new URL(url).searchParams)
  expect(imported.profiles?.find((item) => item.id === imported.activeProfileId)?.svgMode).toBe('prompt')
})

it.each([false, true])('uses the selected writer channel and returns SVG (separate=%s)', async (separate) => {
  const requests: { url: string; key: string | null; body: Record<string, unknown> }[] = []
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
    requests.push({ url: String(url), key: new Headers(init?.headers).get('Authorization'), body: JSON.parse(String(init?.body)) })
    return Response.json(requests.length === 1 ? { data: [{ b64_json: 'aW1hZ2U=' }] }
      : { choices: [{ message: { content: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10"/></svg>' } }] })
  })
  const active = { ...profile, svgSeparateConnection: separate, svgReasoningEffort: 'high' as const }
  const onSvgReferences = vi.fn(async () => {})
  const result = await callImageApi({ ...options, onSvgReferences, settings: normalizeSettings({ profiles: [active], activeProfileId: active.id }) })
  expect(requests.map(({ url, key }) => [url, key])).toEqual([
    ['https://direct.apioai.com/v1/images/generations', 'Bearer main-test'],
    separate ? ['https://writer.example/v1/chat/completions', 'Bearer writer-test']
      : ['https://direct.apioai.com/v1/chat/completions', 'Bearer main-test'],
  ])
  expect(requests[0].body).toMatchObject({ model: profile.model, output_format: 'png' })
  expect(requests[1].body).toMatchObject({ model: 'my-writer', reasoning_effort: 'high' })
  expect(JSON.stringify(requests[1].body)).toContain('data:image/png;base64,aW1hZ2U=')
  expect(onSvgReferences).toHaveBeenCalledExactlyOnceWith(0, ['data:image/png;base64,aW1hZ2U='])
  const svg = atob(result.images[0].split(',')[1])
  expect(result.images[0]).toMatch(/^data:image\/svg\+xml;base64,/)
  expect(svg).toContain('<svg')
  expect(svg).toContain('<rect')
  expect(result.actualParams?.output_format).toBe('svg')
})

it.each([
  ['3840x2160', 'width="1920" height="1080" viewBox="-10 5 1920 1080"', '3840', '2160', '-10 5 1920 1080'],
  ['3840x2160', 'width="1920px" height="1080px"', '3840', '2160', '0 0 1920 1080'],
  ['auto', 'width="800" height="600"', '800', '600', null],
])('keeps drawing coordinates when setting the output size (%s, %s)', async (size, attrs, width, height, viewBox) => {
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json({
    choices: [{ message: { content: `<svg xmlns="http://www.w3.org/2000/svg" ${attrs}><rect width="40" height="20"/></svg>` } }],
  }))
  const result = await callSvgWriter({ ...options, params: { ...options.params, size } }, profile, async () => ({ images: ['bitmap'] }))
  const root = new DOMParser().parseFromString(atob(result.images[0].split(',')[1]), 'image/svg+xml').documentElement
  expect([root.getAttribute('width'), root.getAttribute('height'), root.getAttribute('viewBox')]).toEqual([width, height, viewBox])
})

it('retains the matching references across extra images, writer failures and raster failures', async () => {
  const render = vi.fn()
    .mockResolvedValueOnce({ images: ['good-a', 'bad-b'] })
    .mockRejectedValueOnce(new Error('raster failed'))
    .mockResolvedValueOnce({ images: ['good-c'] })
  const references = new Map<number, string[]>()
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (_, init) => {
    const bitmap = JSON.parse(String(init?.body)).messages[1].content[1].image_url.url
    expect([...references.values()].flat()).toContain(bitmap)
    if (bitmap === 'bad-b') return Response.json({ error: 'writer failed' }, { status: 400 })
    return Response.json({ choices: [{ message: { content: `<svg xmlns="http://www.w3.org/2000/svg"><title>${bitmap}</title></svg>` } }] })
  })
  const result = await callSvgWriter({
    ...options, params: { ...options.params, n: 3 },
    onSvgReferences: async (index, images) => { references.set(index, images) },
  }, profile, render)
  expect([...references.entries()]).toEqual([[0, ['good-a', 'bad-b']], [2, ['good-c']]])
  expect(result.images.map((url) => atob(url.split(',')[1]))).toEqual([expect.stringContaining('good-a'), expect.stringContaining('good-c')])
  expect(result.failedRequests?.map((item) => item.requestIndex)).toEqual([1, 2])
})

it('checks independent credentials before generating a bitmap and omits both keys from ordinary share links', async () => {
  const fetch = vi.spyOn(globalThis, 'fetch')
  const incomplete = normalizeSettings({ profiles: [{ ...profile, svgApiKey: '' }], activeProfileId: profile.id })
  await expect(callImageApi({ ...options, settings: incomplete })).rejects.toThrow('SVG API Key')
  expect(fetch).not.toHaveBeenCalled()
  const url = createCustomProfileImportUrl('https://canvas.example', profile, undefined, { includeApiKey: false, useNewApiAddress: false, useNewApiKey: false, useNewApiModel: false })
  const shared = JSON.parse(new URL(url).searchParams.get('settings')!).profiles[0]
  expect(shared).toMatchObject({ svgBaseUrl: profile.svgBaseUrl, svgSeparateConnection: true })
  expect(JSON.stringify(shared)).not.toMatch(/main-test|writer-test/)
})
