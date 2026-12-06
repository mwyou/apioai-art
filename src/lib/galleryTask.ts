import type { ApiProfile, AppSettings, TaskParams, TaskRecord } from '../types'
import { isPromptOnlySvg } from './galleryChannels'
import { isVectorOrAnimatedFormat } from './imageModels'
import { getTaskParamSupport } from './paramCompatibility'
import { createTransparentOutputMeta } from './transparentImage'

export function createGalleryTask(id: string, settings: AppSettings, profile: ApiProfile, prompt: string, params: TaskParams, inputImageIds: string[]): TaskRecord {
  const transparent = params.transparent_output && profile.transparentBackgroundMethod === 'local' && !isVectorOrAnimatedFormat(params.output_format)
    ? createTransparentOutputMeta(prompt) : null
  const promptOnly = isPromptOnlySvg(profile, params.output_format)
  return {
    id, prompt, params, inputImageIds: promptOnly ? [] : inputImageIds,
    apiProvider: profile.provider, apiProfileId: profile.id, apiProfileName: profile.name,
    apiModel: promptOnly ? profile.svgModel : profile.model,
    svgMode: params.output_format === 'svg' ? profile.svgMode : undefined,
    paramSupport: getTaskParamSupport(settings, profile),
    transparentOutput: transparent?.transparentOutput, transparentPrompt: transparent?.effectivePrompt,
    outputImages: [], status: 'running', error: null, createdAt: Date.now(), finishedAt: null, elapsed: null,
  }
}
