import type { AgentChat, AgentTurn, TaskRecord } from '../types'
import { call } from './dbTauri'
import { dbTransaction, STORE_AGENT_CHATS } from './idb'
import { isTauri } from './platform'

const prefix = 'agent.chat.'
let writing = Promise.resolve()

function strings(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string' && Boolean(v)) : []
}

export function readAgentChats(value: unknown): AgentChat[] {
  if (!Array.isArray(value)) return []
  return value.flatMap((chat) => {
    if (!chat || typeof chat.id !== 'string' || !chat.id || !Array.isArray(chat.turns)) return []
    const turns: AgentTurn[] = []
    for (const turn of chat.turns) {
      if (!turn || typeof turn.id !== 'string' || typeof turn.prompt !== 'string') continue
      const interrupted = turn.status === 'running'
      turns.push({
        id: turn.id, prompt: turn.prompt, reply: typeof turn.reply === 'string' ? turn.reply : '',
        inputImageIds: strings(turn.inputImageIds), taskIds: strings(turn.taskIds),
        status: interrupted || turn.status === 'error' ? 'error' : turn.status === 'stopped' ? 'stopped' : 'done',
        error: interrupted ? '上次请求已中断' : typeof turn.error === 'string' ? turn.error : undefined,
      })
    }
    return [{ id: chat.id, title: typeof chat.title === 'string' ? chat.title : turns[0]?.prompt.slice(0, 48) || '',
      updatedAt: Number.isFinite(chat.updatedAt) ? chat.updatedAt : 0, turns }]
  })
}

export async function loadAgentChats(): Promise<AgentChat[]> {
  await writing
  if (!isTauri) return readAgentChats(await dbTransaction(STORE_AGENT_CHATS, 'readonly', (s) => s.getAll()))
  const values = await call<Record<string, string>>('kv_get_all')
  const chats = Object.entries(values).flatMap(([key, raw]) => {
    if (!key.startsWith(prefix)) return []
    try {
      return [JSON.parse(raw)]
    } catch (err) {
      console.warn('读取对话记录失败', key, err)
      return []
    }
  })
  return readAgentChats(chats)
}

export function writeAgentChat(id: string, chat: AgentChat | null) {
  const write = writing.then(async () => {
    if (isTauri) {
      if (chat) await call('kv_set', { key: prefix + id, value: JSON.stringify(chat) })
      else await call('kv_remove', { key: prefix + id })
    } else {
      if (chat) await dbTransaction(STORE_AGENT_CHATS, 'readwrite', (s) => s.put(chat))
      else await dbTransaction(STORE_AGENT_CHATS, 'readwrite', (s) => s.delete(id))
    }
  })
  writing = write.catch(() => {})
  return write
}

export interface AgentImageRef { ref: string; imageId: string; taskId?: string; prompt?: string }

export function agentTurnImages(turn: AgentTurn, turnIndex: number, tasks: ReadonlyMap<string, TaskRecord>) {
  const refs: AgentImageRef[] = turn.inputImageIds.map((imageId, i) => ({ ref: `r${turnIndex + 1}-upload${i + 1}`, imageId }))
  turn.taskIds.forEach((id, job) => {
    const task = tasks.get(id)
    task?.outputImages.forEach((imageId, i) => {
      refs.push({ ref: `r${turnIndex + 1}-job${job + 1}-img${i + 1}`, imageId, taskId: id, prompt: task.prompt })
    })
  })
  return refs
}
