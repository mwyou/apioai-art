import { describe, expect, it } from 'vitest'
import { normalizeSettings, mergeImportedSettings } from './apiProfiles'
import { getAgentImageProfile, getAgentModelGroups } from './agentImageProfile'

const profiles = [
  { id: 'gallery', provider: 'openai', model: 'gallery-one,gallery-two', selectedModel: 'gallery-two', baseUrl: 'https://gallery.example', apiKey: 'gallery-key' },
  { id: 'images', provider: 'google', model: 'gemini-test', baseUrl: 'https://images.example', apiKey: 'image-key' },
]

describe('Agent API', () => {
  it('starts with a separate blank connection even when the gallery is configured', () => {
    const settings = normalizeSettings({ profiles })
    expect(getAgentImageProfile(settings)).toMatchObject({ baseUrl: '', apiKey: '', model: '' })
    expect(settings.agentApi.textModel).toBe('')
  })

  it('keeps an explicit Agent image model separate from the saved channel model list', () => {
    const settings = normalizeSettings({
      profiles, activeProfileId: 'gallery',
      agentApi: { baseUrl: 'https://agent.example', apiKey: 'agent-key', textModel: 'chat', imageModel: 'own-image', imageProfileId: 'images', channelModel: 'custom-image' },
    })
    expect(getAgentImageProfile(settings)).toMatchObject({ provider: 'google', baseUrl: 'https://images.example', model: 'custom-image', apiKey: 'image-key' })
    expect(getAgentImageProfile(settings, '')).toMatchObject({ baseUrl: 'https://agent.example', model: 'own-image', apiKey: 'agent-key' })
    expect(getAgentModelGroups(settings).find((group) => group.profileId === 'images')?.models).toEqual(['gemini-test', 'custom-image'])
    expect(settings.profiles[1].model).toBe('gemini-test')
    expect(getAgentImageProfile(settings, 'deleted')).toBeUndefined()
  })

  it('lists only keyed image channels and keeps the Agent text model out of their options', () => {
    const settings = normalizeSettings({
      profiles: [{ ...profiles[0], apiKey: '  ' }, { ...profiles[1], model: '' }],
      agentApi: { apiKey: 'agent-key', textModel: 'gpt-6.2-sol', imageProfileId: 'gallery', channelModel: 'old-image' },
    })
    expect(getAgentModelGroups(settings).map((group) => [group.profileId, group.models])).toEqual([['', []], ['images', []]])
    const noAgentKey = { ...settings, agentApi: { ...settings.agentApi, apiKey: ' ', imageModel: 'own-image' } }
    expect(getAgentModelGroups(noAgentKey).map((group) => group.profileId)).toEqual(['images'])
    expect(getAgentModelGroups({ ...noAgentKey, profiles: settings.profiles.map((p) => ({ ...p, apiKey: '' })) })).toEqual([])
  })

  it('keeps a cleared Agent image model blank even when the selected channel has saved models', () => {
    const settings = normalizeSettings({ profiles, agentApi: { imageProfileId: 'gallery', channelModel: '' } })
    expect(getAgentImageProfile(settings)?.model).toBe('')
    expect(getAgentModelGroups(settings)[0].models).toEqual(['gallery-one', 'gallery-two'])
  })

  it('takes a one-time copy of a configured earlier Agent connection and preserves it on channel-only imports', () => {
    const settings = normalizeSettings({ profiles, activeProfileId: 'gallery', agentTextProfileId: 'images', agentTextModel: 'chat' })
    expect(settings.agentApi).toMatchObject({ textModel: 'chat', baseUrl: 'https://images.example', apiKey: 'image-key', imageProfileId: 'gallery', channelModel: 'gallery-two' })
    const changed = normalizeSettings({ ...settings, activeProfileId: 'images', profiles: profiles.map((p) => ({ ...p, apiKey: 'changed' })) })
    expect(changed.agentApi).toEqual(settings.agentApi)
    expect(mergeImportedSettings(changed, { profiles }, { preserveInternalIds: true }).agentApi).toEqual(settings.agentApi)
  })

  it('preserves Agent settings when importing gallery channels over the default gallery and restores an explicit Agent backup', () => {
    const current = normalizeSettings({ agentApi: { baseUrl: 'https://agent.example', textModel: 'chat', apiKey: 'agent-key' } })
    expect(mergeImportedSettings(current, { profiles }).agentApi).toEqual(current.agentApi)
    expect(mergeImportedSettings(current, { profiles }, { preserveInternalIds: true }).agentApi).toEqual(current.agentApi)
    const backup = normalizeSettings({ profiles, agentApi: { ...current.agentApi, apiKey: 'backup-key' } })
    expect(mergeImportedSettings(current, backup, { preserveInternalIds: true }).agentApi).toEqual(backup.agentApi)
  })
})
