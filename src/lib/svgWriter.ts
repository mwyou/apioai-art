import DOMPurify from 'dompurify'
import type { ApiProfile } from '../types'
import { blobToDataUrl } from './dataUrl'
import { createSettingsForApiProfile } from './apiProfiles'
import { getSvgWriterConnection } from './galleryChannels'
import { t as tr } from './i18n'
import { apiFetch } from './platform'
import { callConcurrentImageRequests, getApiErrorMessage, mergeConcurrentApiResults, type CallApiOptions, type CallApiResult } from './imageApiShared'

export async function callSvgWriter(opts: CallApiOptions, profile: ApiProfile, render: (options: CallApiOptions) => Promise<CallApiResult>) {
  const connection = getSvgWriterConnection(profile)
  if (connection.error) throw new Error(connection.error)
  const { url, key, model } = connection
  const promptOnly = profile.svgMode === 'prompt'
  const target = /^(\d+)\s*[x×]\s*(\d+)$/i.exec(opts.params.size.trim())
  const canvas = target ? `Set the outer SVG width to ${target[1]} and height to ${target[2]} pixels, with a matching aspect ratio.`
    : promptOnly ? 'Choose a canvas size and aspect ratio that suit the requested composition.' : 'Use the dimensions and aspect ratio of the reference.'
  const artDirection = promptOnly ? [
    'Create an original, self-contained, editable SVG directly from the user’s description. Follow their subject, style, wording and layout.',
    'Draw the artwork with vector paths, shapes and gradients. Use legible typography, preserve intentional whitespace and keep the composition inside the canvas.',
  ] : [
    'Recreate the supplied reference image as a self-contained, editable SVG. Use its visible artwork as the source of truth.',
    'Match the silhouettes, facial features, layering, gradients, shadows and negative space present in the reference. Use paths and shapes for the artwork.',
    'Keep the original wording, line breaks, relative font sizes and alignment. Check that titles and captions have separate space and stay inside the canvas.',
  ]
  const background = promptOnly ? opts.params.background : undefined
  const backgroundInstruction = background === 'transparent' ? 'Leave the canvas background transparent.'
    : background === 'opaque' ? 'Fill the canvas with an opaque background.' : ''
  const instruction = [...artDirection, canvas, backgroundInstruction, 'Include a viewBox. Return only the complete SVG document.'].filter(Boolean).join(' ')
  const writeSvg = async (bitmap?: string) => {
    const timeout = AbortSignal.timeout(profile.timeout * 1000)
    const signal = opts.signal ? AbortSignal.any([opts.signal, timeout]) : timeout
    const response = await apiFetch(url, {
      method: 'POST', signal,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
      body: JSON.stringify({
        model,
        ...(profile.svgReasoningEffort ? { reasoning_effort: profile.svgReasoningEffort } : {}),
        messages: [
          { role: 'system', content: instruction },
          { role: 'user', content: bitmap === undefined ? opts.prompt : [{ type: 'text', text: opts.prompt }, { type: 'image_url', image_url: { url: bitmap } }] },
        ],
      }),
    })
    if (!response.ok) throw new Error(tr('SVG 编写模型 {0} 调用失败：{1}', model, await getApiErrorMessage(response)))
    const content = (await response.json())?.choices?.[0]?.message?.content
    const source = typeof content === 'string' ? content.trim().replace(/^```(?:svg|xml)?\s*\n?/i, '').replace(/\s*```$/, '') : ''
    const root = new DOMParser().parseFromString(source, 'image/svg+xml').documentElement
    if (root.localName !== 'svg' || root.namespaceURI !== 'http://www.w3.org/2000/svg') throw new Error('SVG 编写接口未返回有效的 SVG 图像')
    if (target) {
      const viewBox = root.getAttribute('viewBox')?.trim().split(/[\s,]+/).map(Number)
      if (!(viewBox?.length === 4 && viewBox.every(Number.isFinite) && viewBox[2] > 0 && viewBox[3] > 0)) {
        const width = Number(root.getAttribute('width')?.trim().replace(/px$/i, ''))
        const height = Number(root.getAttribute('height')?.trim().replace(/px$/i, ''))
        const hasSize = Number.isFinite(width) && width > 0 && Number.isFinite(height) && height > 0
        root.setAttribute('viewBox', hasSize ? `0 0 ${width} ${height}` : `0 0 ${target[1]} ${target[2]}`)
      }
      root.setAttribute('width', target[1])
      root.setAttribute('height', target[2])
      if (root instanceof SVGSVGElement) {
        root.style.removeProperty('width')
        root.style.removeProperty('height')
      }
    }
    const clean = DOMPurify.sanitize(root, { USE_PROFILES: { svg: true, svgFilters: true }, FORBID_TAGS: ['foreignObject', 'image'] })
    return blobToDataUrl(new Blob([clean], { type: 'image/svg+xml' }))
  }
  if (promptOnly) {
    return callConcurrentImageRequests(opts, async () => ({
      images: [await writeSvg()], actualParams: { output_format: 'svg' },
    }))
  }
  const settings = profile.streamImages ? createSettingsForApiProfile(opts.settings, { ...profile, streamImages: false }) : opts.settings
  // 按发起顺序合并。某次请求意外返回多张底图时，每张图也有独立的成品或错误槽位。
  const requests = await Promise.allSettled(Array.from({ length: opts.params.n }, async (_, requestIndex) => {
    const raster = await render({
      ...opts, settings, params: { ...opts.params, output_format: 'png', n: 1 },
      onPartialImage: undefined, onFalRequestEnqueued: undefined, onCustomTaskEnqueued: undefined,
    })
    if (!raster.images.length) throw new Error('接口未返回图片数据')
    await opts.onSvgReferences?.(requestIndex, raster.images)
    opts.signal?.throwIfAborted()
    return Promise.allSettled(raster.images.map(async (bitmap, index): Promise<CallApiResult> => ({
      images: [await writeSvg(bitmap)],
      actualParams: { ...(raster.actualParamsList?.[index] ?? raster.actualParams), output_format: 'svg' },
      revisedPrompts: [raster.revisedPrompts?.[index]],
      searchGrounding: index === 0 ? raster.searchGrounding : undefined,
    })))
  }))
  return mergeConcurrentApiResults(requests.flatMap((request) => request.status === 'fulfilled' ? request.value : [request]))
}
