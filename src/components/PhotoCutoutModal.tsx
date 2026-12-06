import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useCloseOnEscape } from '../hooks/useCloseOnEscape'
import { usePreventBackgroundScroll } from '../hooks/usePreventBackgroundScroll'
import { canvasToBlob, loadImage } from '../lib/canvasImage'
import { blobToDataUrl } from '../lib/dataUrl'
import { t as tr } from '../lib/i18n'
import type { PhotoColor, PhotoCutoutOptions } from '../lib/photoCutout'
import { saveFile } from '../lib/saveFile'
import { useStore } from '../store'
import { CloseIcon, DownloadIcon, ImportIcon, TransparentBgIcon } from './icons'

const DEFAULT_TOLERANCE = 14
const previewStage = 'photo-cutout-grid flex min-h-28 items-center justify-center overflow-hidden rounded-xl sm:min-h-44'

interface Props {
  onClose: () => void
  editor?: { source: string; onApply: (image: HTMLImageElement) => void }
}

export default function PhotoCutoutModal({ onClose, editor }: Props) {
  const dialog = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const output = useRef<HTMLCanvasElement>(null)
  const worker = useRef<Worker | null>(null)
  const revision = useRef(0)
  const saving = useRef<AbortController | null>(null)
  const [file, setFile] = useState<File | null>(null)
  const [photo, setPhoto] = useState<{ url: string; width: number; height: number } | null>(null)
  const [point, setPoint] = useState<PhotoCutoutOptions['point']>()
  const [tolerance, setTolerance] = useState(DEFAULT_TOLERANCE)
  const [color, setColor] = useState<PhotoColor | null>(null)
  const [ready, setReady] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [error, setError] = useState('')
  useCloseOnEscape(true, onClose)
  usePreventBackgroundScroll(true, dialog)

  function chooseFile(next?: File) {
    if (editor || !next || next === file || saving.current) return
    setPhoto(null)
    setReady(false)
    setError('')
    setPoint(undefined)
    setTolerance(DEFAULT_TOLERANCE)
    setFile(next)
  }

  useEffect(() => {
    const previous = document.activeElement
    dialog.current?.focus()
    return () => {
      saving.current?.abort()
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus()
    }
  }, [])

  useEffect(() => {
    const url = editor?.source ?? (file ? URL.createObjectURL(file) : '')
    if (!url) return
    let active = true
    const failed = () => {
      if (!active) return
      setReady(false)
      setError(tr('无法处理这张照片，请重新选择 JPG、PNG 或 WebP 图片'))
    }
    async function load() {
      const image = await loadImage(url)
      if (!active) return
      const canvas = document.createElement('canvas')
      canvas.width = image.naturalWidth
      canvas.height = image.naturalHeight
      const context = canvas.getContext('2d', { willReadFrequently: true })
      if (!context) throw new Error('Canvas')
      context.drawImage(image, 0, 0)
      const pixels = context.getImageData(0, 0, canvas.width, canvas.height)
      canvas.width = canvas.height = 0
      const localWorker = new Worker(new URL('../lib/photoCutout.worker.ts', import.meta.url), { type: 'module' })
      worker.current = localWorker
      localWorker.onerror = failed
      localWorker.onmessage = ({ data }: MessageEvent<{ revision: number; pixels: ImageData; color: PhotoColor | null }>) => {
        if (!active || data.revision !== revision.current) return
        const ctx = output.current?.getContext('2d')
        if (!ctx) return failed()
        ctx.putImageData(data.pixels, 0, 0)
        setColor(data.color)
        setReady(true)
      }
      localWorker.postMessage({ source: pixels }, [pixels.data.buffer])
      setPhoto({ url, width: image.naturalWidth, height: image.naturalHeight })
    }
    void load().catch(failed)
    return () => {
      active = false
      worker.current?.terminate()
      worker.current = null
      if (!editor?.source) URL.revokeObjectURL(url)
    }
  }, [file, editor?.source])

  useLayoutEffect(() => {
    if (!photo) return
    const current = ++revision.current
    setReady(false)
    const timer = window.setTimeout(() => {
      worker.current?.postMessage({ revision: current, point, tolerance })
    }, 100)
    return () => window.clearTimeout(timer)
  }, [photo, point, tolerance])

  async function finish() {
    if ((!editor && !file) || !ready || !output.current || saving.current) return
    const controller = new AbortController()
    saving.current = controller
    setExporting(true)
    setError('')
    try {
      const blob = await canvasToBlob(output.current)
      controller.signal.throwIfAborted()
      if (editor) {
        const image = await loadImage(await blobToDataUrl(blob))
        controller.signal.throwIfAborted()
        editor.onApply(image)
      } else if (file) {
        const base = file.name.replace(/\.[^.]+$/, '') || 'photo'
        const saved = await saveFile(blob, base + '-transparent.png', { signal: controller.signal })
        if (saved && !controller.signal.aborted) useStore.getState().showToast(tr('透明 PNG 已导出'), 'success')
      }
    } catch {
      if (!controller.signal.aborted) setError(editor ? tr('应用透明背景失败，请重试') : tr('PNG 导出失败，请重试'))
    } finally {
      saving.current = null
      if (!controller.signal.aborted) setExporting(false)
    }
  }

  return createPortal(
    <div className="fixed inset-0 z-[85] flex items-center justify-center bg-black/35 p-3 backdrop-blur-sm sm:p-5" data-no-drag-select
      onClick={(e) => { if (e.target === e.currentTarget) onClose() }}
      onDragEnter={(e) => { e.preventDefault(); e.stopPropagation() }} onDragOver={(e) => { e.preventDefault(); e.stopPropagation() }}
      onDragLeave={(e) => e.stopPropagation()}
      onDrop={(e) => { e.preventDefault(); e.stopPropagation(); chooseFile(e.dataTransfer.files[0]) }}
      onPaste={(e) => { e.stopPropagation(); if (e.clipboardData.files.length) { e.preventDefault(); chooseFile(e.clipboardData.files[0]) } }}>
      <div ref={dialog} role="dialog" aria-modal="true" aria-labelledby="photo-cutout-title" tabIndex={-1}
        onKeyDown={(event) => {
          if (event.key !== 'Tab') return
          const controls = event.currentTarget.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled):not(.hidden)')
          const first = controls[0], last = controls[controls.length - 1]
          if (event.shiftKey && (document.activeElement === first || document.activeElement === dialog.current)) {
            event.preventDefault(); last?.focus()
          } else if (!event.shiftKey && document.activeElement === last) {
            event.preventDefault(); first?.focus()
          }
        }}
        className="custom-scrollbar max-h-[90dvh] w-full max-w-2xl space-y-4 overflow-y-auto rounded-3xl bg-white p-5 text-gray-800 shadow-2xl outline-none dark:bg-gray-900 dark:text-gray-100">
        <div className="flex items-center gap-2">
          <TransparentBgIcon className="h-5 w-5 text-blue-500" />
          <h2 id="photo-cutout-title" className="text-base font-semibold">{tr('本地去背景')}</h2>
          <button type="button" aria-label={tr('关闭')} onClick={onClose} className="ml-auto rounded-lg p-1.5 text-gray-500 hover:bg-gray-100 dark:hover:bg-white/10"><CloseIcon className="h-4 w-4" /></button>
        </div>
        {!editor && <input ref={input} type="file" accept="image/png,image/jpeg,image/webp,image/bmp,image/avif" className="hidden" aria-label={tr('选择照片')}
          onChange={(e) => { chooseFile(e.target.files?.[0]); e.target.value = '' }} />}
        {!photo && editor && !error && <p role="status" className="text-sm text-gray-500">{tr('正在读取照片…')}</p>}
        {!photo && !editor && <>
          <p className="text-sm text-gray-600 dark:text-gray-300">{tr('适合纯色或近色背景。照片仅在本机处理，无需 API Key。')}</p>
          <button type="button" onClick={() => input.current?.click()} className="flex min-h-36 w-full flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-blue-300 bg-blue-50/60 p-4 text-sm font-medium text-blue-700 hover:bg-blue-50 dark:border-blue-500/50 dark:bg-blue-500/10 dark:text-blue-300">
            <ImportIcon className="h-6 w-6" />
            {file && !error ? tr('正在读取照片…') : tr('选择或拖入照片')}
          </button>
        </>}
        {photo && <>
          <div className="grid grid-cols-2 gap-2 sm:gap-4">
            <figure className="min-w-0">
              <figcaption className="mb-1.5 text-xs font-medium text-gray-600 dark:text-gray-300">{tr('原图 · 点击背景取色')}</figcaption>
              <div className={previewStage}>
                <button type="button" aria-label={tr('在原图中取背景色')} disabled={exporting} className="relative inline-flex max-w-full cursor-crosshair"
                  onClick={(e) => {
                    const bounds = e.currentTarget.getBoundingClientRect()
                    const coordinate = (value: number) => Math.max(0, Math.min(1, value))
                    setPoint(e.detail ? { x: coordinate((e.clientX - bounds.left) / bounds.width), y: coordinate((e.clientY - bounds.top) / bounds.height) } : { x: 0.5, y: 0.5 })
                  }}>
                  <img src={photo.url} alt={tr('原图')} className="block h-auto max-h-[40vh] w-auto max-w-full" />
                  {point && <span aria-hidden="true" className="pointer-events-none absolute h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-[0_0_0_1px_black]" style={{ left: point.x * 100 + '%', top: point.y * 100 + '%' }} />}
                </button>
              </div>
            </figure>
            <figure className="min-w-0" aria-busy={!ready && !error}>
              <figcaption className="mb-1.5 text-xs font-medium text-gray-600 dark:text-gray-300">{tr('透明预览')}</figcaption>
              <div className={previewStage}>
                <canvas ref={output} width={photo.width} height={photo.height} aria-label={tr('透明预览')} className="block h-auto max-h-[40vh] w-auto max-w-full" />
              </div>
            </figure>
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
            <label className="flex min-w-44 flex-1 items-center gap-3">
              <span className="shrink-0">{tr('颜色容差')}</span>
              <input className="min-w-12 flex-1 accent-blue-600" type="range" min={0} max={100} value={tolerance} disabled={exporting} onChange={(e) => setTolerance(Number(e.target.value))} />
              <span className="w-7 text-right tabular-nums text-gray-500">{tolerance}</span>
            </label>
            <button type="button" disabled={!point || exporting} onClick={() => setPoint(undefined)}
              className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-blue-600 hover:bg-blue-50 disabled:text-gray-500 dark:text-blue-300 dark:hover:bg-white/5">
              <span aria-hidden="true" className="h-3.5 w-3.5 rounded border border-gray-400" style={{ backgroundColor: color ? 'rgb(' + color.join(',') + ')' : 'transparent' }} />{tr('自动取色')}
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-3 border-t border-gray-200 pt-3 text-sm dark:border-gray-700">
            {!editor && <button type="button" onClick={() => input.current?.click()} disabled={exporting} className="font-medium text-blue-600 dark:text-blue-300">{tr('更换照片')}</button>}
            <span className="text-xs tabular-nums text-gray-500">{photo.width} × {photo.height}</span>
            <button type="button" disabled={!ready || exporting} onClick={() => void finish()}
              className="ml-auto inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 font-medium text-white hover:bg-blue-700 disabled:opacity-50">
              {!editor && <DownloadIcon className="h-4 w-4" />}{editor ? tr('应用到画板') : exporting ? tr('正在导出') : tr('导出透明 PNG')}
            </button>
          </div>
        </>}
        {error && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{error}</p>}
      </div>
    </div>, document.body,
  )
}
