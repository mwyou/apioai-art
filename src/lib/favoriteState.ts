import type { FavoriteCollection, TaskRecord } from '../types'

export const ALL_FAVORITES_COLLECTION_ID = '__all_favorites__'
export const DEFAULT_FAVORITE_COLLECTION_ID = '__default_favorites__'
export const DEFAULT_FAVORITE_COLLECTION_NAME = '默认'

export function normalizeFavoriteCollectionName(value: string) {
  return value.trim().replace(/\s+/g, ' ')
}

export function createDefaultFavoriteCollection(now = Date.now()): FavoriteCollection {
  return {
    id: DEFAULT_FAVORITE_COLLECTION_ID,
    name: DEFAULT_FAVORITE_COLLECTION_NAME,
    createdAt: now,
    updatedAt: now,
  }
}

export function normalizeFavoriteCollections(value: unknown, now = Date.now()): FavoriteCollection[] {
  const collections = Array.isArray(value) ? value : []
  const normalized: FavoriteCollection[] = []
  const ids = new Set<string>()
  for (const item of collections) {
    if (!item || typeof item !== 'object') continue
    const collection = item as Partial<FavoriteCollection>
    if (typeof collection.id !== 'string' || !collection.id.trim()) continue
    if (collection.id === ALL_FAVORITES_COLLECTION_ID || ids.has(collection.id)) continue
    const name = normalizeFavoriteCollectionName(typeof collection.name === 'string' ? collection.name : '')
    if (!name) continue
    ids.add(collection.id)
    normalized.push({
      id: collection.id,
      name: name.slice(0, 60),
      createdAt: typeof collection.createdAt === 'number' ? collection.createdAt : now,
      updatedAt: typeof collection.updatedAt === 'number' ? collection.updatedAt : now,
    })
  }
  return normalized
}

export function ensureDefaultFavoriteCollection(collections: FavoriteCollection[], now = Date.now()) {
  if (collections.length > 0) return collections
  return [createDefaultFavoriteCollection(now)]
}

export function resolveDefaultFavoriteCollectionId(collections: FavoriteCollection[], preferredId: unknown) {
  if (preferredId === null) return null
  if (typeof preferredId === 'string' && collections.some((collection) => collection.id === preferredId)) return preferredId
  if (collections.some((collection) => collection.id === DEFAULT_FAVORITE_COLLECTION_ID)) return DEFAULT_FAVORITE_COLLECTION_ID
  return collections[0]?.id ?? null
}

export function normalizeFavoriteCollectionIds(value: unknown) {
  if (!Array.isArray(value)) return []
  return Array.from(new Set(value.filter((id): id is string => typeof id === 'string' && Boolean(id) && id !== ALL_FAVORITES_COLLECTION_ID)))
}

export function sameFavoriteCollectionIds(a: string[], b: string[]) {
  if (a.length !== b.length) return false
  const bSet = new Set(b)
  return a.every((id) => bSet.has(id))
}

export function getTaskFavoriteCollectionIds(task: TaskRecord) {
  return normalizeFavoriteCollectionIds(task.favoriteCollectionIds)
}

export function normalizeFavoritePatch(task: TaskRecord, patch: Partial<TaskRecord>, defaultFavoriteCollectionId: string | null): Partial<TaskRecord> {
  if ('favoriteCollectionIds' in patch) {
    const ids = normalizeFavoriteCollectionIds(patch.favoriteCollectionIds)
    return { ...patch, favoriteCollectionIds: ids, isFavorite: ids.length > 0 }
  }
  if ('isFavorite' in patch) {
    if (patch.isFavorite) {
      const ids = normalizeFavoriteCollectionIds(task.favoriteCollectionIds)
      return { ...patch, favoriteCollectionIds: ids.length ? ids : defaultFavoriteCollectionId ? [defaultFavoriteCollectionId] : [] }
    }
    return { ...patch, favoriteCollectionIds: [] }
  }
  return patch
}

type FavoriteViewState = {
  filterFavorite: boolean
  activeFavoriteCollectionId: string | null
  favoriteCollections: FavoriteCollection[]
  defaultFavoriteCollectionId: string | null
}

/**
 * 在收藏夹页新建任务时应加入的收藏夹：当前收藏夹，加上重试时原任务所在的收藏夹。
 * 总览和“全部收藏”没有对应收藏夹，两者都没有时加入默认收藏夹。
 */
export function getNewTaskFavoritePatch(view: FavoriteViewState, sourceCollectionIds: string[] = []): Pick<TaskRecord, 'favoriteCollectionIds' | 'isFavorite'> | null {
  if (!view.filterFavorite) return null
  const collectionIds = new Set(view.favoriteCollections.map((collection) => collection.id))
  const ids = [...new Set([view.activeFavoriteCollectionId ?? '', ...sourceCollectionIds])].filter((id) => collectionIds.has(id))
  if (!ids.length && view.defaultFavoriteCollectionId) ids.push(view.defaultFavoriteCollectionId)
  return ids.length ? { favoriteCollectionIds: ids, isFavorite: true } : null
}

export function normalizeLoadedFavoriteState(tasks: TaskRecord[], collections: unknown, preferredDefaultFavoriteCollectionId: unknown, now = Date.now()) {
  let changed = false
  const normalizedCollections = ensureDefaultFavoriteCollection(normalizeFavoriteCollections(collections, now), now)
  const defaultFavoriteCollectionId = resolveDefaultFavoriteCollectionId(normalizedCollections, preferredDefaultFavoriteCollectionId)
  const collectionIds = new Set(normalizedCollections.map((collection) => collection.id))
  const normalizedTasks = tasks.map((task) => {
    const currentIds = task.favoriteCollectionIds ?? []
    const ids = getTaskFavoriteCollectionIds(task).filter((id) => collectionIds.has(id))
    const isFavorite = ids.length > 0
    if (ids.length === currentIds.length && ids.every((id, index) => id === currentIds[index]) && Boolean(task.isFavorite) === isFavorite) return task
    changed = true
    return { ...task, favoriteCollectionIds: ids, isFavorite }
  })
  return { tasks: normalizedTasks, collections: normalizedCollections, defaultFavoriteCollectionId, changed }
}

export function mergeFavoriteCollections(current: FavoriteCollection[], imported: unknown, now = Date.now()) {
  const importedCollections = normalizeFavoriteCollections(imported, now)
  if (!importedCollections.length) return { collections: current, importedCollections }
  const collections = ensureDefaultFavoriteCollection(normalizeFavoriteCollections([...current, ...importedCollections], now), now)
  return { collections, importedCollections }
}

type DeleteFavoriteCollectionInput = {
  collections: FavoriteCollection[]
  defaultFavoriteCollectionId: string | null
  activeFavoriteCollectionId: string | null
  selectedFavoriteCollectionIds: string[]
  selectedTaskIds: string[]
  tasks: TaskRecord[]
  collectionId: string
  deleteTasks: boolean
}

export function deleteFavoriteCollectionState(input: DeleteFavoriteCollectionInput) {
  if (!input.collectionId || input.collectionId === ALL_FAVORITES_COLLECTION_ID) return null
  if (input.collections.length <= 1 || !input.collections.some((collection) => collection.id === input.collectionId)) return null

  const collections = input.collections.filter((collection) => collection.id !== input.collectionId)
  const collectionIds = new Set(collections.map((collection) => collection.id))
  const taskIdsToDelete: string[] = []
  const updatedTasks: TaskRecord[] = []
  for (const task of input.tasks) {
    const currentIds = getTaskFavoriteCollectionIds(task)
    if (!currentIds.includes(input.collectionId)) continue
    const favoriteCollectionIds = currentIds.filter((id) => id !== input.collectionId && collectionIds.has(id))
    if (input.deleteTasks && !favoriteCollectionIds.length) {
      taskIdsToDelete.push(task.id)
      continue
    }
    const updated = { ...task, favoriteCollectionIds, isFavorite: favoriteCollectionIds.length > 0 }
    updatedTasks.push(updated)
  }
  const activeDeleted = input.activeFavoriteCollectionId === input.collectionId

  return {
    collections,
    defaultFavoriteCollectionId: input.defaultFavoriteCollectionId === input.collectionId
      ? collections[0]?.id ?? null
      : resolveDefaultFavoriteCollectionId(collections, input.defaultFavoriteCollectionId),
    activeFavoriteCollectionId: activeDeleted ? null : input.activeFavoriteCollectionId,
    selectedFavoriteCollectionIds: activeDeleted
      ? []
      : input.selectedFavoriteCollectionIds.filter((id) => id !== input.collectionId),
    selectedTaskIds: activeDeleted ? [] : input.selectedTaskIds,
    updatedTasks,
    taskIdsToDelete,
  }
}
