import { useState } from 'react'
import type { TaskRecord } from '../types'
import { useStore } from '../store'
import { downloadImageEntriesAsZip, downloadImageIds, getDownloadErrorMessage, getSvgReferenceZipEntries, withSaveLocation } from '../lib/downloadImages'
import { t as tr } from '../lib/i18n'
import SourceImagePanel from './SourceImagePanel'

export default function SvgReferencePanel({ task, slot, outputId, sources }: {
  task: TaskRecord
  slot: number
  outputId: string
  sources: Record<string, string>
}) {
  const showToast = useStore((state) => state.showToast)
  const [saving, setSaving] = useState(false)
  const references = task.svgReferenceImages ?? []
  const visible = references.flatMap((id, index) => id && (task.status !== 'done' || index === slot) ? [{
    id,
    src: sources[id],
    zoomLabel: tr('放大第 {0} 张底图', index + 1),
    position: references.length > 1 ? `${index + 1} / ${references.length}` : undefined,
  }] : [])
  if (!visible.length) return null

  const download = async () => {
    setSaving(true)
    try {
      const entries = getSvgReferenceZipEntries(task)
      const result = entries.length === 1
        ? await downloadImageIds([entries[0].imageId], entries[0].fileNameBase)
        : await downloadImageEntriesAsZip(entries, `task-${task.id}-svg-references`)
      if (result.canceled) return
      if (!result.successCount) showToast(getDownloadErrorMessage(result.error), 'error')
      else if (result.failCount) showToast(tr('部分下载失败：成功 {0}，失败 {1}', result.successCount, result.failCount), 'error')
      else showToast(withSaveLocation(tr('下载成功'), result.location), 'success')
    } catch (err) {
      showToast(getDownloadErrorMessage(err), 'error')
    } finally {
      setSaving(false)
    }
  }

  const label = task.outputImages.length
    ? references.length > 1 ? tr('全部一起下载（ZIP）') : tr('一起下载（ZIP）')
    : references.filter(Boolean).length > 1 ? tr('打包下载底图') : tr('下载底图')
  return (
    <SourceImagePanel title={tr('SVG 参考底图')} images={visible} outputId={outputId}
      downloadLabel={label} saving={saving} onDownload={download} />
  )
}
