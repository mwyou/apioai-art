import type { MouseEventHandler } from 'react'
import { useStore } from '../store'
import { DownloadIcon } from './icons'

interface SourceImage {
  id: string
  src?: string
  zoomLabel: string
  position?: string
}

interface Props {
  title: string
  images: SourceImage[]
  outputId: string
  downloadLabel: string
  onDownload: MouseEventHandler<HTMLButtonElement>
  saving?: boolean
}

export default function SourceImagePanel({ title, images, outputId, downloadLabel, onDownload, saving }: Props) {
  const openImage = useStore((state) => state.setLightboxImageId)
  return (
    <section aria-label={title} className="mb-5">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 md:mr-7">
        <h3 className="text-xs font-medium text-gray-500 dark:text-gray-400">{title}</h3>
        <button type="button" disabled={saving} onClick={onDownload}
          className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium text-blue-700 hover:bg-blue-50 focus-visible:outline-blue-500 disabled:opacity-50 dark:text-blue-300 dark:hover:bg-blue-500/10">
          <DownloadIcon className="h-3.5 w-3.5" />{downloadLabel}
        </button>
      </div>
      <div className={images.length > 1 ? 'grid grid-cols-2 gap-2' : ''}>
        {images.map((image, index) => (
          <button key={index} type="button" aria-label={image.zoomLabel}
            onClick={() => openImage(image.id, outputId ? [...new Set([outputId, image.id])] : images.map((item) => item.id))}
            className="relative block h-36 w-full overflow-hidden rounded-lg border border-gray-200 bg-gray-50 focus-visible:outline-blue-500 dark:border-white/10 dark:bg-black/20 md:h-44">
            {image.src && <img src={image.src} data-image-id={image.id} alt={title} className="saveable-image h-full w-full cursor-zoom-in object-contain" />}
            {image.position && <span className="absolute bottom-1.5 left-1.5 rounded bg-black/60 px-1.5 text-xs text-white">{image.position}</span>}
          </button>
        ))}
      </div>
    </section>
  )
}
