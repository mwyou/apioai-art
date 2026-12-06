import { describe, expect, it } from 'vitest'
import { DEFAULT_PARAMS } from '../types'
import { DEFAULT_SETTINGS } from './apiProfiles'
import { normalizePersistedState } from './persistedState'
import { createDefaultFavoriteCollection } from './favoriteState'

const fallback = {
  settings: DEFAULT_SETTINGS, params: DEFAULT_PARAMS, dismissedCodexCliPrompts: ['current'],
  favoriteCollections: [createDefaultFavoriteCollection(1)], defaultFavoriteCollectionId: null,
}
describe('persisted state codec', () => {
  it('retains new defaults when no settings were persisted', () => {
    expect(normalizePersistedState({}, fallback, 100)!.settings.profiles[0].model).toBe(DEFAULT_SETTINGS.profiles[0].model)
  })

  it.each(['xhigh', 'max'] as const)('restores the %s GPT Image 2.5 quality level', (quality) => {
    const result = normalizePersistedState({ params: { ...DEFAULT_PARAMS, quality } }, fallback, 100)!

    expect(result.params.quality).toBe(quality)
  })

  it('keeps only http(s) reference image source URLs', () => {
    const result = normalizePersistedState({
      imageSourceUrls: { a: 'https://example.com/a.png', b: 'data:image/png;base64,AA', c: 1 },
    }, fallback, 100)!

    expect(result.imageSourceUrls).toEqual({ a: 'https://example.com/a.png' })
    expect(normalizePersistedState({ imageSourceUrls: [] }, fallback, 100)!.imageSourceUrls).toEqual({})
  })

  it('rejects non-record unknown data and falls back field-by-field for an invalid record', () => {
    class ExternalState {}

    expect(normalizePersistedState(null, fallback, 100)).toBeNull()
    expect(normalizePersistedState([], fallback, 100)).toBeNull()
    expect(normalizePersistedState(new Date(), fallback, 100)).toBeNull()
    expect(normalizePersistedState(new Map(), fallback, 100)).toBeNull()
    expect(normalizePersistedState(new ExternalState(), fallback, 100)).toBeNull()

    const result = normalizePersistedState({
      params: { quality: 'invalid', n: Number.NaN },
      dismissedCodexCliPrompts: 'invalid',
      favoriteCollections: 'invalid',
      setPrompt: 'external action must not escape the codec',
    }, fallback, 100)!

    expect(result.params).toEqual(DEFAULT_PARAMS)
    expect(result.dismissedCodexCliPrompts).toEqual(['current'])
    expect(result.favoriteCollections).toEqual(fallback.favoriteCollections)
    expect(result).not.toHaveProperty('setPrompt')
  })

  it('preserves an empty deployed profile snapshot when restoring persisted state', () => {
    const result = normalizePersistedState({
      previousPresetConfig: {
        customProviders: [{ id: 'provider-a', name: 'Provider A', submit: { path: 'generate' } }],
        profiles: [],
      },
    }, fallback)!

    expect(result.previousPresetConfig?.profiles).toEqual([])
    expect(result.previousPresetConfig?.customProviders).toEqual([
      expect.objectContaining({ id: 'provider-a' }),
    ])
  })

})
