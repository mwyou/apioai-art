import { describe, expect, it } from 'vitest'
import { getSelectedImageMentionLabel } from './promptImageMentions'
import { updateInputDraftImages, normalizeInputDraft } from './inputDraftState'
import type { InputDraft } from '../types'

const imageA = { id: 'image-a', dataUrl: 'a' }
const imageB = { id: 'image-b', dataUrl: 'b' }
describe('input draft image and mention transforms', () => {
  it('renumbers retained image mentions and clears a mask whose target was removed', () => {
    const draft: InputDraft = {
      prompt: `保留 ${getSelectedImageMentionLabel(1)}，删除 ${getSelectedImageMentionLabel(0)}`,
      inputImages: [imageA, imageB],
      maskDraft: {
        targetImageId: imageA.id,
        maskDataUrl: 'data:image/png;base64,mask',
        updatedAt: 1,
      },
      maskEditorImageId: imageA.id,
    }

    expect({ ...draft, ...updateInputDraftImages(draft, [imageB]) }).toEqual({
      prompt: `保留 ${getSelectedImageMentionLabel(0)}，删除 @已移除图片`,
      inputImages: [imageB],
      maskDraft: null,
      maskEditorImageId: null,
    })
  })

  it('preserves mention position when an image id is replaced by an equivalent image', () => {
    const draft: InputDraft = {
      prompt: `修改 ${getSelectedImageMentionLabel(0)}`,
      inputImages: [imageA],
      maskDraft: null,
      maskEditorImageId: null,
    }

    expect(updateInputDraftImages(draft, [imageB], { equivalentImageIds: { [imageA.id]: imageB.id } })).toMatchObject({
      prompt: `修改 ${getSelectedImageMentionLabel(0)}`,
      inputImages: [imageB],
    })
  })

})

it('validates external input and mask fields', () => {
  expect(normalizeInputDraft({ prompt: 12, inputImages: [false, { id: 'ok' }], maskDraft: {} })).toEqual({
    prompt: '', inputImages: [{ id: 'ok', dataUrl: '' }], maskDraft: null, maskEditorImageId: null,
  })
})
