const IMAGE_MIME_BY_EXTENSION: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
  svg: 'image/svg+xml',
}

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = ''
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  }
  return btoa(binary)
}

export function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return bytes
}

export function getImageFileExtension(mime: string): string | undefined {
  const type = mime.split(';', 1)[0].trim().toLowerCase()
  return type === 'image/svg+xml' ? 'svg' : /^image\/(\w+)$/.exec(type)?.[1]
}

export function dataUrlToBytes(dataUrl: string): { ext: string; bytes: Uint8Array } {
  const comma = dataUrl.indexOf(',')
  const header = dataUrl.slice(5, comma)
  const ext = getImageFileExtension(header) ?? 'png'
  const payload = dataUrl.slice(comma + 1)
  const bytes = ext === 'svg' && !/;base64$/i.test(header)
    ? new TextEncoder().encode(decodeURIComponent(payload))
    : base64ToBytes(payload)
  return { ext, bytes }
}

export function bytesToDataUrl(bytes: Uint8Array, filePath: string): string {
  const ext = filePath.split('.').pop()?.toLowerCase() ?? 'png'
  const mime = IMAGE_MIME_BY_EXTENSION[ext] ?? 'image/png'
  return `data:${mime};base64,${bytesToBase64(bytes)}`
}

export async function blobToDataUrl(blob: Blob, fallbackMime = 'application/octet-stream'): Promise<string> {
  return `data:${blob.type || fallbackMime};base64,${bytesToBase64(new Uint8Array(await blob.arrayBuffer()))}`
}

export function fileToDataUrl(file: File): Promise<string> {
  return blobToDataUrl(file, file.type || 'application/octet-stream')
}
