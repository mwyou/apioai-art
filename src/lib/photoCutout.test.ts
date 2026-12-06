import { expect, it } from 'vitest'
import { detectPhotoBackground, removePhotoBackground, type PhotoColor } from './photoCutout'

function photo(width: number, height: number, rgb: PhotoColor, alpha = 255) {
  const data = new Uint8ClampedArray(width * height * 4)
  for (let i = 0; i < data.length; i += 4) data.set([...rgb, alpha], i)
  return { data, width, height }
}

it('removes an arbitrary border color and preserves enclosed subject details unless sampled', () => {
  const color: PhotoColor = [221, 202, 176]
  const image = photo(5, 5, color)
  for (let y = 1; y < 4; y++) for (let x = 1; x < 4; x++) image.data.set([20, 50, 78, 255], (y * 5 + x) * 4)
  image.data.set([...color, 180], 12 * 4)
  expect(detectPhotoBackground(image)).toEqual(color)
  removePhotoBackground(image, { color, tolerance: 0 })
  expect(image.data[3]).toBe(0)
  expect(image.data[6 * 4 + 3]).toBe(255)
  expect(image.data[12 * 4 + 3]).toBe(180)
  removePhotoBackground(image, { color, tolerance: 0, point: { x: 0.5, y: 0.5 } })
  expect(image.data[12 * 4 + 3]).toBe(0)
})

it('keeps existing transparency and feathers only colors in the selected tolerance band', () => {
  const color: PhotoColor = [240, 240, 240]
  const image = photo(4, 1, color)
  image.data.set([210, 210, 210, 180], 4)
  image.data.set([110, 90, 35, 143], 8)
  image.data.set([0, 0, 0, 0], 12)
  const exact = { ...image, data: image.data.slice() }
  removePhotoBackground(exact, { color, tolerance: 0 })
  expect(exact.data[7]).toBe(180)
  removePhotoBackground(image, { color, tolerance: 10 })
  expect(image.data[7]).toBeGreaterThan(0)
  expect(image.data[7]).toBeLessThan(180)
  expect([...image.data.slice(8)]).toEqual([110, 90, 35, 143, 0, 0, 0, 0])
})

it('leaves an already transparent border alone, including single-pixel images', () => {
  const image = photo(1, 3, [0, 0, 0], 0)
  image.data.set([180, 40, 60, 255], 4)
  const copy = image.data.slice()
  const color = detectPhotoBackground(image)
  expect(color).toBeNull()
  removePhotoBackground(image, { color, tolerance: 80 })
  expect(image.data).toEqual(copy)
  const one = photo(1, 1, [15, 40, 120])
  removePhotoBackground(one, { color: detectPhotoBackground(one), tolerance: 0 })
  expect(one.data[3]).toBe(0)
})
