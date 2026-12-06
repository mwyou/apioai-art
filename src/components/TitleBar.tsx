import { t as tr } from '../lib/i18n'
import { useEffect, useState } from 'react'
import { getCurrentWindow } from '@tauri-apps/api/window'

const BUTTON = 'flex h-full flex-1 items-center justify-center text-gray-600 transition-colors dark:text-gray-300'

/** 窗口控件独立于页面弹窗，关闭请求经过客户端的保存与确认流程。 */
export default function TitleBar() {
  const [maximized, setMaximized] = useState(false)

  useEffect(() => {
    const win = getCurrentWindow()
    const sync = () => win.isMaximized().then(setMaximized).catch((err) => console.warn('无法读取窗口状态：', err))
    void sync()
    // 拖动调整大小时每帧最多查一次
    let frame = 0
    const unlisten = win.onResized(() => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => void sync())
    })
    return () => {
      cancelAnimationFrame(frame)
      void unlisten.then((fn) => fn())
    }
  }, [])

  const run = (action: string, fn: () => Promise<void>) => fn().catch((err) => console.error(`${action}失败：`, err))

  return (
    <>
      <div aria-hidden="true" data-no-drag-select data-tauri-drag-region className="fixed inset-x-0 top-0 z-[130] h-1" />
      <div data-no-drag-select className="window-controls fixed right-0 top-0 z-[130] flex select-none">
        <button type="button" aria-label={tr('最小化')} className={`${BUTTON} hover:bg-black/[0.06] dark:hover:bg-white/[0.08]`} onClick={() => run(tr('最小化窗口'), () => getCurrentWindow().minimize())}>
          <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true"><path d="M0 5h10" stroke="currentColor" /></svg>
        </button>
        <button type="button" aria-label={maximized ? tr('向下还原') : tr('最大化')} className={`${BUTTON} hover:bg-black/[0.06] dark:hover:bg-white/[0.08]`} onClick={() => run(tr('切换最大化'), () => getCurrentWindow().toggleMaximize())}>
          {maximized
            ? <svg width="10" height="10" viewBox="0 0 10 10" fill="none" stroke="currentColor" aria-hidden="true"><path d="M2.5 2.5V.5h7v7h-2M.5 2.5h7v7h-7z" /></svg>
            : <svg width="10" height="10" viewBox="0 0 10 10" fill="none" stroke="currentColor" aria-hidden="true"><path d="M.5.5h9v9h-9z" /></svg>}
        </button>
        <button type="button" aria-label={tr('关闭窗口')} className={`${BUTTON} hover:bg-[#c42b1c] hover:text-white dark:hover:text-white`} onClick={() => run(tr('关闭窗口'), () => getCurrentWindow().close())}>
          <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true"><path d="M0 0l10 10M10 0L0 10" stroke="currentColor" /></svg>
        </button>
      </div>
    </>
  )
}
