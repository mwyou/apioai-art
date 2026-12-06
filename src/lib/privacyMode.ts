import type { AgentChat, BatchProgress, InputDraft, TaskRecord } from '../types'

/** 进入隐私模式前的输入框，退出时恢复；隐私模式期间持久化也使用它，刷新后不丢失 */
export interface PrivacyInputSnapshot extends InputDraft {
  reusedTaskApiProfileId: string | null
  reusedTaskApiProfileName: string | null
  reusedTaskApiProfileMissing: boolean
  reusedTaskApiModel: string | null
}

export interface PrivacyModeState {
  startedAt: number
  hiddenTaskIds: Set<string>
  hiddenAgentChatIds?: Set<string>
  inputSnapshot: PrivacyInputSnapshot
  /** 进入时停止的批量提交中尚未提交的提示词数，退出时提示 */
  stoppedBatchPrompts: number
}

type PrivacySourceState = PrivacyInputSnapshot & { tasks: TaskRecord[]; agentChats?: AgentChat[]; batchProgress: BatchProgress | null }

export function createPrivacyModeState(state: PrivacySourceState, now: number): PrivacyModeState {
  return {
    startedAt: now,
    hiddenTaskIds: new Set(state.tasks.map((task) => task.id)),
    hiddenAgentChatIds: new Set(state.agentChats?.map((chat) => chat.id)),
    inputSnapshot: {
      prompt: state.prompt,
      inputImages: state.inputImages,
      maskDraft: state.maskDraft,
      // 退出时不重新打开遮罩编辑器
      maskEditorImageId: null,
      reusedTaskApiProfileId: state.reusedTaskApiProfileId,
      reusedTaskApiProfileName: state.reusedTaskApiProfileName,
      reusedTaskApiProfileMissing: state.reusedTaskApiProfileMissing,
      reusedTaskApiModel: state.reusedTaskApiModel,
    },
    stoppedBatchPrompts: state.batchProgress ? state.batchProgress.total - state.batchProgress.started : 0,
  }
}

export function isPrivacyHiddenTask(privacy: PrivacyModeState | null, task: Pick<TaskRecord, 'id' | 'createdAt'>) {
  if (!privacy) return false
  return task.createdAt < privacy.startedAt || privacy.hiddenTaskIds.has(task.id)
}

export function getPrivacySnapshotImageIds(privacy: PrivacyModeState | null) {
  if (!privacy) return []
  return privacy.inputSnapshot.inputImages.flatMap((img) => img.markupImageId ? [img.id, img.markupImageId] : [img.id])
}
