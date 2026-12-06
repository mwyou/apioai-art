import { describe, expect, it } from 'vitest'
import { createPrivacyModeState, getPrivacySnapshotImageIds, isPrivacyHiddenTask } from './privacyMode'

describe('gallery privacy', () => {
  const task = { id: 'old', createdAt: 90 }
  const privacy = createPrivacyModeState({
    tasks: [], prompt: 'draft', inputImages: [{ id: 'ref', dataUrl: '', markupImageId: 'markup' }],
    maskDraft: null, maskEditorImageId: 'ref', reusedTaskApiProfileId: null, reusedTaskApiProfileName: null,
    reusedTaskApiProfileMissing: false, reusedTaskApiModel: null, batchProgress: { total: 5, started: 2, finished: 1 },
  }, 100)
  it('hides earlier tasks and shows newly created ones', () => {
    expect(isPrivacyHiddenTask(privacy, task)).toBe(true)
    expect(isPrivacyHiddenTask(privacy, { id: 'new', createdAt: 101 })).toBe(false)
    expect(isPrivacyHiddenTask(null, task)).toBe(false)
  })
  it('preserves draft images, markup and pending batch count', () => {
    expect(getPrivacySnapshotImageIds(privacy)).toEqual(['ref', 'markup'])
    expect(privacy.inputSnapshot.maskEditorImageId).toBeNull()
    expect(privacy.stoppedBatchPrompts).toBe(3)
  })
})
