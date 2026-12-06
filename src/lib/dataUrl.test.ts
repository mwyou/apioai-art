import { describe, expect, it } from 'vitest'
import { blobToDataUrl, bytesToDataUrl, dataUrlToBytes } from './dataUrl'

describe('dataUrl helpers', () => {
  it('converts image data URLs to bytes with extension', () => {
    const result = dataUrlToBytes('data:image/png;base64,AQID')

    expect(result.ext).toBe('png')
    expect(Array.from(result.bytes)).toEqual([1, 2, 3])
  })

  it('converts bytes to image data URLs from file extension', () => {
    expect(bytesToDataUrl(new Uint8Array([1, 2, 3]), 'images/output.webp')).toBe('data:image/webp;base64,AQID')
  })

  it.each(['data:image/svg+xml;base64,PHN2Zy8+', 'data:image/svg+xml;charset=utf-8;base64,PHN2Zy8+', 'data:image/svg+xml,%3Csvg%2F%3E'])('round-trips SVG bytes and file type (%s)', (url) => {
    const { ext, bytes } = dataUrlToBytes(url)
    expect(ext).toBe('svg')
    expect(bytesToDataUrl(bytes, `poster.${ext}`)).toBe('data:image/svg+xml;base64,PHN2Zy8+')
  })

  it('converts blobs to data URLs with fallback MIME', async () => {
    await expect(blobToDataUrl(new Blob([new Uint8Array([1, 2, 3])]), 'image/png')).resolves.toBe('data:image/png;base64,AQID')
  })
})
