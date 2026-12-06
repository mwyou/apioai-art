import { t as tr, collectionDisplayName } from '../../lib/i18n'
import { useStore } from '../../store'
import { ALL_FAVORITES_COLLECTION_ID, DEFAULT_FAVORITE_COLLECTION_NAME } from '../../lib/favoriteState'

export function useFavoriteCollectionTitle() {
  const activeFavoriteCollectionId = useStore((s) => s.activeFavoriteCollectionId)
  const collections = useStore((s) => s.favoriteCollections)
  if (!activeFavoriteCollectionId) return ''
  if (activeFavoriteCollectionId === ALL_FAVORITES_COLLECTION_ID) return tr('全部')
  const collection = collections.find((item) => item.id === activeFavoriteCollectionId)
  return collection ? collectionDisplayName(collection) : tr(DEFAULT_FAVORITE_COLLECTION_NAME)
}
