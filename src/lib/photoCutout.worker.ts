import { detectPhotoBackground, removePhotoBackground, type PhotoColor, type PhotoCutoutOptions } from './photoCutout'

type WorkerRequest = { source: ImageData } | (Omit<PhotoCutoutOptions, 'color'> & { revision: number })
let source: ImageData
let automatic: PhotoColor | null

self.onmessage = ({ data }: MessageEvent<WorkerRequest>) => {
  if ('source' in data) {
    source = data.source
    automatic = detectPhotoBackground(source)
    return
  }
  let color = automatic
  if (data.point) {
    const x = Math.min(source.width - 1, Math.floor(data.point.x * source.width))
    const y = Math.min(source.height - 1, Math.floor(data.point.y * source.height))
    const i = (y * source.width + x) * 4
    color = source.data[i + 3] ? [source.data[i], source.data[i + 1], source.data[i + 2]] : null
  }
  const pixels = new ImageData(new Uint8ClampedArray(source.data), source.width, source.height)
  removePhotoBackground(pixels, { ...data, color })
  self.postMessage({ pixels, color, revision: data.revision }, { transfer: [pixels.data.buffer] })
}
