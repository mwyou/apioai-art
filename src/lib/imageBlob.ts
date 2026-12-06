import type { StoredImage, StoredImageThumbnail } from '../types'
import { blobToDataUrl } from './dataUrl'
import { dataUrlToPayload, RAW_DATA_URL_MIME } from './dbTauri'
import { dbTransaction, STORE_IMAGES, STORE_THUMBNAILS, THUMBNAIL_VERSION_INDEX } from './idb'

/** 原图和缩略图优先存为 Blob，非规范 data URL 以原串保存。 */
export type StoredImageRecord = Omit<StoredImage, 'dataUrl'> & { dataUrl?: string; blob?: Blob }
export type StoredThumbnailRecord = Omit<StoredImageThumbnail, 'thumbnailDataUrl'> & { thumbnailDataUrl?: string; blob?: Blob }

let blobStorageEnabled = true
export function disableBlobStorage(reason: unknown) {
  blobStorageEnabled = false
  console.warn('当前浏览器无法在 IndexedDB 中可靠地保存 Blob，改为保存 dataUrl 字符串', reason)
}

/**
 * dataUrl 转成 Blob。图片 id 是 dataUrl 原串的哈希，读回时必须得到完全相同的字符串，
 * 因此只转换规范 base64、且 mime 经 Blob 规范化（转小写等）后不变的 dataUrl，其他返回 undefined
 */
export function dataUrlToLosslessBlob(dataUrl: string): Blob | undefined {
  const payload = dataUrlToPayload(dataUrl)
  if (payload.mime === RAW_DATA_URL_MIME) return undefined
  const blob = new Blob([payload.bytes as BlobPart], { type: payload.mime })
  return blob.type === payload.mime ? blob : undefined
}

export function toImageRecord(image: StoredImage): StoredImageRecord {
  const blob = blobStorageEnabled ? dataUrlToLosslessBlob(image.dataUrl) : undefined
  if (!blob) return image
  const { dataUrl, ...rest } = image
  return { ...rest, blob }
}

export function toThumbnailRecord(thumbnail: StoredImageThumbnail): StoredThumbnailRecord {
  const blob = blobStorageEnabled ? dataUrlToLosslessBlob(thumbnail.thumbnailDataUrl) : undefined
  if (!blob) return thumbnail
  const { thumbnailDataUrl, ...rest } = thumbnail
  return { ...rest, blob }
}

/** 浏览器原生 FileReader 编码 base64 比在 JS 中拼接快数倍；没有 FileReader（测试环境）或输出不是预期格式时退回手动编码 */
async function readBlobAsDataUrl(blob: Blob) {
  if (typeof FileReader === 'undefined') return blobToDataUrl(blob)
  const result = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(blob)
  })
  return result.startsWith(`data:${blob.type};base64,`) ? result : blobToDataUrl(blob)
}

/** Blob 读取失败时视为图片不存在，避免一张坏图让启动恢复等流程整体失败 */
export async function fromImageRecord(rec: StoredImageRecord | undefined): Promise<StoredImage | undefined> {
  if (!rec?.blob) return rec as StoredImage | undefined
  const { blob, ...rest } = rec
  try {
    return { ...rest, dataUrl: await readBlobAsDataUrl(blob) }
  } catch (err) {
    console.warn('读取图片失败', rec.id, err)
    return undefined
  }
}

export async function fromThumbnailRecord(rec: StoredThumbnailRecord | undefined): Promise<StoredImageThumbnail | undefined> {
  if (!rec?.blob) return rec as StoredImageThumbnail | undefined
  const { blob, ...rest } = rec
  try {
    return { ...rest, thumbnailDataUrl: await readBlobAsDataUrl(blob) }
  } catch (err) {
    console.warn('读取缩略图失败', rec.id, err)
    return undefined
  }
}

/** 原始记录（Blob 不转换），供显示缩略图、导出等可以直接使用二进制的场景 */
export function getStoredImageRecord(id: string) {
  return dbTransaction<StoredImageRecord | undefined>(STORE_IMAGES, 'readonly', (s) => s.get(id))
}

export function getStoredThumbnailRecord(id: string) {
  return dbTransaction<StoredThumbnailRecord | undefined>(STORE_THUMBNAILS, 'readonly', (s) => s.get(id))
}

/** 已有指定版本缩略图的图片 id，只查索引，不读取缩略图和原图内容 */
export async function getFreshThumbnailIds(version: number): Promise<string[]> {
  const keys = await dbTransaction(STORE_THUMBNAILS, 'readonly', (s) => s.index(THUMBNAIL_VERSION_INDEX).getAllKeys(version))
  return keys.map(String)
}

/** 读取用于显示的缩略图：Blob 直接生成 Blob URL，省去 base64 编码；旧格式仍返回 dataUrl */
export async function getThumbnailSource(id: string, version: number) {
  const rec = await getStoredThumbnailRecord(id)
  if (!rec || rec.thumbnailVersion !== version) return undefined
  const src = rec.blob ? URL.createObjectURL(rec.blob) : rec.thumbnailDataUrl
  if (!src) return undefined
  return { src, width: rec.width, height: rec.height, thumbnailVersion: rec.thumbnailVersion }
}
