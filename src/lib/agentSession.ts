import type { AgentChat, AgentTurn, InputImage } from '../types'
import { deleteUnreferencedImageIds, genId, runAgentGalleryTask, useStore } from '../store'
import { agentConnectionError, runAgentChat } from './agentChatApi'
import { writeAgentChat } from './agentHistory'
import { createSettingsForApiProfile, validateApiProfile } from './apiProfiles'
import { getAgentImageProfile } from './agentImageProfile'
import { persistTaskInputImages } from './inputImages'

const running = new Map<string, AbortController>()

export function stopAgentChat(id: string) {
  running.get(id)?.abort()
}

function putChat(chat: AgentChat) {
  useStore.setState((state) => ({ agentChats: [chat, ...state.agentChats.filter((c) => c.id !== chat.id)] }))
  return writeAgentChat(chat.id, chat)
}

export async function branchAgentChat(chat: AgentChat, index: number) {
  const copy: AgentChat = { id: genId(), title: chat.turns[index].prompt.slice(0, 48), updatedAt: Date.now(), turns: chat.turns.slice(0, index + 1) }
  await putChat(copy)
  return copy.id
}

export async function deleteAgentChat(id: string) {
  if (running.has(id)) return
  const chat = useStore.getState().agentChats.find((item) => item.id === id)
  if (!chat) return
  useStore.setState((state) => ({ agentChats: state.agentChats.filter((item) => item.id !== id) }))
  try {
    await writeAgentChat(id, null)
  } catch (error) {
    useStore.setState((state) => ({ agentChats: [...state.agentChats, chat] }))
    throw error
  }
  await deleteUnreferencedImageIds(chat.turns.flatMap((turn) => turn.inputImageIds))
}

export async function sendAgentTurn(id: string, prompt: string, inputs: InputImage[]) {
  const state = useStore.getState()
  const { settings, params } = state
  const api = settings.agentApi
  const configError = agentConnectionError(api)
  if (configError) throw new Error(configError)
  if (!prompt.trim()) return
  if (running.has(id)) throw new Error('请等待生成完成，或先停止生成')
  const controller = new AbortController()
  running.set(id, controller)
  const unsubscribe = useStore.subscribe((next, prev) => {
    if (next.privacyModeEpoch !== prev.privacyModeEpoch ||
      (next.agentChats.length < prev.agentChats.length && !next.agentChats.some((item) => item.id === id))) controller.abort()
  })
  const previous = useStore.getState().agentChats.find((chat) => chat.id === id)
  let turn: AgentTurn = { id: genId(), prompt: prompt.trim(), reply: '', inputImageIds: inputs.map((i) => i.id), taskIds: [], status: 'running' }
  const chat: AgentChat = {
    id, title: previous?.title || turn.prompt.slice(0, 48), updatedAt: Date.now(), turns: [...previous?.turns ?? [], turn],
  }
  const save = (patch: Partial<AgentTurn>) => {
    turn = { ...turn, ...patch }
    chat.turns = [...chat.turns.slice(0, -1), turn]
    return putChat({ ...chat, updatedAt: Date.now() })
  }
  try {
    await save({})
    controller.signal.throwIfAborted()
    const stored = await persistTaskInputImages(inputs, false)
    controller.signal.throwIfAborted()
    if (stored.some((img, i) => img.id !== turn.inputImageIds[i])) await save({ inputImageIds: stored.map((image) => image.id) })
    const imageProfile = getAgentImageProfile(settings)
    const imageSettings = imageProfile && createSettingsForApiProfile(settings, imageProfile)
    const imageConfigError = imageProfile ? validateApiProfile(imageProfile, params.output_format) : '请选择 Agent 生图渠道'
    await runAgentChat({
      api, chat, imageConfigError: imageConfigError ?? undefined, tasks: () => useStore.getState().tasks, signal: controller.signal,
      onText: (text) => save({ reply: [turn.reply, text].filter(Boolean).join('\n\n') }),
      generate: async (jobs) => {
        controller.signal.throwIfAborted()
        if (!imageSettings) throw new Error('请选择 Agent 生图渠道')
        const ids = jobs.map(() => genId())
        await save({ taskIds: [...turn.taskIds, ...ids] })
        return Promise.all(jobs.map(async (job, i) => {
          try {
            const task = await runAgentGalleryTask(ids[i], job.prompt, job.inputIds, params, imageSettings, controller.signal)
            return { taskId: ids[i], error: task?.error || (task?.outputImages.length ? undefined : 'No image was returned.') }
          } catch (error) {
            return { taskId: ids[i], error: error instanceof Error ? error.message : String(error) }
          }
        }))
      },
    })
    controller.signal.throwIfAborted()
    running.delete(id)
    await save({ status: 'done' })
  } catch (error) {
    if (running.get(id) === controller) running.delete(id)
    if (useStore.getState().agentChats.find((c) => c.id === id)?.turns.slice(-1)[0]?.id === turn.id) {
      await save(controller.signal.aborted ? { status: 'stopped' } : { status: 'error', error: error instanceof Error ? error.message : String(error) })
    }
  } finally {
    unsubscribe()
  }
}
