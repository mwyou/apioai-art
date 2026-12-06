import type { AgentApiConfig, AgentChat, TaskRecord } from '../types'
import { agentTurnImages, type AgentImageRef } from './agentHistory'
import { DEFAULT_API_TIMEOUT } from './apiProfiles'
import { buildApiUrl } from './devProxy'
import { ensureImageThumbnailCached } from './imageCache'
import { blobToDataUrl } from './dataUrl'
import { getApiErrorMessage } from './imageApiShared'
import { apiFetch } from './platform'

export function agentConnectionError(api: AgentApiConfig) {
  if (!api.baseUrl || !URL.canParse(api.baseUrl) || !['http:', 'https:'].includes(new URL(api.baseUrl).protocol)) return '请填写 Agent 的 HTTP 或 HTTPS Base URL'
  if (!api.apiKey) return '请填写 Agent API Key'
  if (!api.textModel) return '请填写或选择对话模型 ID'
  return ''
}

const referenceList = { type: 'array', items: { type: 'string' }, description: 'Exact reference IDs listed in this conversation, in the order needed.' }
const tools = [
  { type: 'function', function: { name: 'generate_images', description: 'Generate or edit images in the gallery. Supply one job per requested image. Each job may reference prior outputs or uploads.', parameters: {
    type: 'object', properties: { images: { type: 'array', minItems: 1, maxItems: 10, items: {
      type: 'object', properties: { prompt: { type: 'string' }, references: referenceList }, required: ['prompt', 'references'],
    } } }, required: ['images'],
  } } },
  { type: 'function', function: { name: 'inspect_images', description: 'View image previews when you need to see their visual content.', parameters: {
    type: 'object', properties: { references: referenceList }, required: ['references'],
  } } },
]

type Message = { role: 'system' | 'user' | 'assistant' | 'tool'; content: string | null | Array<{ type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } }>; tool_calls?: ToolCall[]; tool_call_id?: string }
type ToolCall = { id: string; type: 'function'; function: { name: string; arguments: string } }
export type AgentImageJob = { prompt: string; inputIds: string[] }

function resolveRefs(value: unknown, refs: Map<string, AgentImageRef>) {
  if (!Array.isArray(value)) throw new Error('Expected an array of reference IDs.')
  return value.map((key) => {
    const entry = typeof key === 'string' ? refs.get(key) : undefined
    if (!entry) throw new Error('Unknown image reference. Use an ID listed in this conversation.')
    return entry
  })
}

export async function runAgentChat(opts: {
  api: AgentApiConfig; imageConfigError?: string; chat: AgentChat; tasks: () => TaskRecord[]; signal: AbortSignal
  onText: (text: string) => Promise<void>
  generate: (jobs: AgentImageJob[]) => Promise<Array<{ taskId: string; error?: string }>>
}) {
  const { api, chat, signal } = opts
  const error = agentConnectionError(api)
  if (error) throw new Error(error)
  const url = buildApiUrl(api.baseUrl, 'chat/completions')
  const refs = new Map<string, AgentImageRef>()
  const messages: Message[] = [{ role: 'system', content: [
    'You are the image creation assistant in APIOAI-ART. Reply in the user’s language.',
    'For a request to draw or edit, use generate_images. Give each job a complete visual prompt and explicitly include the referenced image IDs.',
    'Resolve phrases such as “the second image” against the most recent applicable turn, in the listed display order. Preserve the requested subject and design on edits.',
    'You can inspect uploads and previous results with inspect_images when you need visual details. Never invent image IDs or claim a failed job succeeded.',
    'Generate only the number the user requests (one if unspecified). After the requested outputs exist, reply briefly. For questions that do not ask for images, answer in text.',
  ].join('\n') }]
  const taskMap = new Map(opts.tasks().map((task) => [task.id, task]))
  for (const [i, turn] of chat.turns.entries()) {
    const images = agentTurnImages(turn, i, taskMap)
    images.forEach((image) => refs.set(image.ref, image))
    const uploads = images.filter((image) => !image.taskId).map((image) => image.ref)
    messages.push({ role: 'user', content: turn.prompt + (uploads.length ? '\nUploaded reference IDs: ' + uploads.join(', ') : '') })
    if (i < chat.turns.length - 1) {
      const previous = images.filter((image) => image.taskId).map((image) => ({ reference: image.ref, prompt: image.prompt }))
      messages.push({ role: 'assistant', content: [turn.reply, turn.error, previous.length ? JSON.stringify({ gallery_images_in_order: previous }) : ''].filter(Boolean).join('\n') || turn.status })
    }
  }

  for (let step = 0; step < 12; step++) {
    signal.throwIfAborted()
    const response = await apiFetch(url, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + api.apiKey },
      signal: AbortSignal.any([signal, AbortSignal.timeout(DEFAULT_API_TIMEOUT * 1000)]),
      body: JSON.stringify({ model: api.textModel, messages, tools, stream: false }),
    })
    if (!response.ok) throw new Error(await getApiErrorMessage(response))
    const answer = (await response.json())?.choices?.[0]?.message
    const text = typeof answer?.content === 'string' ? answer.content.trim() : ''
    const calls: ToolCall[] = Array.isArray(answer?.tool_calls) ? answer.tool_calls : []
    signal.throwIfAborted()
    if (!text && !calls.length) throw new Error('文本渠道未返回消息或工具调用')
    if (text) await opts.onText(text)
    if (!calls.length) return
    if (!calls.every((c) => c?.type === 'function' && typeof c.id === 'string' && typeof c.function?.arguments === 'string')) {
      throw new Error('文本渠道返回的工具调用格式有误')
    }
    messages.push({ role: 'assistant', content: text || null, tool_calls: calls })
    const previews: Array<{ type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } }> = []
    for (const call of calls) {
      signal.throwIfAborted()
      if (call.function.name === 'generate_images' && opts.imageConfigError) throw new Error(opts.imageConfigError)
      let result: unknown
      try {
        const args = JSON.parse(call.function.arguments)
        if (call.function.name === 'generate_images') {
          if (!Array.isArray(args.images) || !args.images.length || args.images.length > 10) throw new Error('Supply 1 to 10 image jobs per tool call.')
          const jobs: AgentImageJob[] = args.images.map((item: { prompt?: string; references?: unknown }) => {
            if (!item || typeof item.prompt !== 'string' || !item.prompt.trim()) throw new Error('An image prompt is required.')
            return { prompt: item.prompt.trim(), inputIds: resolveRefs(item.references ?? [], refs).map((r) => r.imageId) }
          })
          const results = await opts.generate(jobs)
          const tasks = new Map(opts.tasks().map((t) => [t.id, t]))
          const turn = chat.turns[chat.turns.length - 1]
          const generated = agentTurnImages(turn, chat.turns.length - 1, tasks).filter((r) => r.taskId)
          generated.forEach((image) => refs.set(image.ref, image))
          result = results.map((job) => ({ images: generated.filter((r) => r.taskId === job.taskId).map((r) => r.ref), error: job.error }))
        } else if (call.function.name === 'inspect_images') {
          const selected = resolveRefs(args.references, refs)
          if (!selected.length || selected.length > 10) throw new Error('Choose 1 to 10 image references.')
          for (const ref of selected) {
            const image = await ensureImageThumbnailCached(ref.imageId)
            if (!image) throw new Error('This image is no longer available.')
            const url = image.src.startsWith('blob:') ? await blobToDataUrl(await (await fetch(image.src)).blob()) : image.src
            previews.push({ type: 'text', text: ref.ref }, { type: 'image_url', image_url: { url } })
          }
          result = { previews: selected.map((r) => r.ref) }
        } else throw new Error('Unknown tool.')
      } catch (cause) {
        signal.throwIfAborted()
        result = { error: cause instanceof Error ? cause.message : String(cause) }
      }
      messages.push({ role: 'tool', tool_call_id: call.id, content: JSON.stringify(result) })
    }
    if (previews.length) messages.push({ role: 'user', content: previews })
  }
  throw new Error('已达到单轮工具调用上限，可发送下一条消息继续')
}
