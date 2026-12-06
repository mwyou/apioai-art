import { useCallback, useMemo } from 'react'
import { useStore } from '../store'
import { getApiProfileModelGroups } from '../lib/apiProfiles'
import { getInputImageProfile } from '../lib/inputImageLimits'

export function useGalleryModelPicker() {
  const setSettings = useStore((s) => s.setSettings)
  const settings = useStore((s) => s.settings)
  const reusedTaskApiProfileId = useStore((s) => s.reusedTaskApiProfileId)
  const reusedTaskApiModel = useStore((s) => s.reusedTaskApiModel)
  const setReusedTaskApiProfile = useStore((s) => s.setReusedTaskApiProfile)
  const setShowSettings = useStore((s) => s.setShowSettings)
  const activeProfile = useMemo(() => getInputImageProfile({ settings, reusedTaskApiProfileId, reusedTaskApiModel }), [settings, reusedTaskApiProfileId, reusedTaskApiModel])
  const visibleModelGroups = useMemo(() => getApiProfileModelGroups(settings, activeProfile.id), [settings, activeProfile.id])
  const handleModelPick = useCallback((profileId: string, model: string) => {
    setReusedTaskApiProfile(null)
    setSettings({
      activeProfileId: profileId,
      profiles: settings.profiles.map((profile) => profile.id === profileId ? { ...profile, selectedModel: model } : profile),
    })
  }, [setReusedTaskApiProfile, setSettings, settings.profiles])
  const openApiSettings = useCallback((profileId?: string) => {
    if (profileId) {
      setReusedTaskApiProfile(null)
      setSettings({ activeProfileId: profileId })
    }
    setShowSettings(true, 'api')
  }, [setReusedTaskApiProfile, setSettings, setShowSettings])
  return { activeProfile, visibleModelGroups, handleModelPick, openApiSettings }
}
