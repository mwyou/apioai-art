import { describe, expect, it } from 'vitest'
import PROMPT_DOC from '../../docs/custom-provider-llm-prompt.md?raw'
import { CUSTOM_PROVIDER_LLM_PROMPT } from './settingsCustomProvider'

describe('自定义服务商提示词文档', () => {
  it('与“复制给 LLM”的提示词一致', () => {
    const block = PROMPT_DOC.slice(PROMPT_DOC.indexOf('````text\n') + 9, PROMPT_DOC.lastIndexOf('\n````'))
    expect(block).toBe(CUSTOM_PROVIDER_LLM_PROMPT)
  })
})
