import { findConnectedBackground } from './transparentImage'

export type PhotoColor = [number, number, number]
type PhotoPixels = Pick<ImageData, 'data' | 'width' | 'height'>
export interface PhotoCutoutOptions {
  color: PhotoColor | null
  tolerance: number
  point?: { x: number; y: number }
}

/** 将相近的边缘颜色归为一组，避免 JPEG 噪点左右取色结果。 */
export function detectPhotoBackground({ data, width, height }: PhotoPixels): PhotoColor | null {
  const bins = new Map<number, { count: number; sums: PhotoColor }>()
  let samples = 0
  let visible = 0
  const sample = (index: number) => {
    samples++
    const offset = index * 4
    if (data[offset + 3] < 128) return
    visible++
    const r = data[offset], g = data[offset + 1], b = data[offset + 2]
    const key = (r >> 4) * 256 + (g >> 4) * 16 + (b >> 4)
    const bin = bins.get(key)
    if (!bin) {
      bins.set(key, { count: 1, sums: [r, g, b] })
      return
    }
    bin.count++
    bin.sums[0] += r
    bin.sums[1] += g
    bin.sums[2] += b
  }
  for (let x = 0; x < width; x++) {
    sample(x)
    if (height > 1) sample((height - 1) * width + x)
  }
  for (let y = 1; y < height - 1; y++) {
    sample(y * width)
    if (width > 1) sample(y * width + width - 1)
  }
  if (visible < samples / 2) return null
  let best: { count: number; sums: PhotoColor } | undefined
  for (const bin of bins.values()) if (!best || bin.count > best.count) best = bin
  if (!best) return null
  return [Math.round(best.sums[0] / best.count), Math.round(best.sums[1] / best.count), Math.round(best.sums[2] / best.count)]
}

export function removePhotoBackground(pixels: PhotoPixels, { color, tolerance, point }: PhotoCutoutOptions) {
  if (!color) return
  const { data, width, height } = pixels
  // 容差用 RGB 通道差表示，过渡带仅处理与背景连通的抗锯齿边缘。
  const threshold = tolerance * 2.55
  const feather = threshold * 0.35
  const distance = (i: number) => Math.max(
    Math.abs(data[i] - color[0]), Math.abs(data[i + 1] - color[1]), Math.abs(data[i + 2] - color[2]),
  )
  const seed = point && Math.min(height - 1, Math.floor(point.y * height)) * width + Math.min(width - 1, Math.floor(point.x * width))
  const mask = findConnectedBackground(width, height, (i) => !data[i * 4 + 3] || distance(i * 4) <= threshold + feather, seed)
  for (let i = 0; i < mask.length; i++) {
    const offset = i * 4
    if (!mask[i] || !data[offset + 3]) continue
    const delta = distance(offset) - threshold
    if (delta <= 0) {
      data[offset + 3] = 0
      continue
    }
    const opacity = Math.min(1, delta / feather)
    for (let c = 0; c < 3; c++) data[offset + c] = (data[offset + c] - color[c] * (1 - opacity)) / opacity
    data[offset + 3] *= opacity
  }
}
