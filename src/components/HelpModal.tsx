import { t as tr } from '../lib/i18n'
import { useState, useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { useCloseOnEscape } from '../hooks/useCloseOnEscape'
import { usePreventBackgroundScroll } from '../hooks/usePreventBackgroundScroll'
import { DEEP_LINK_PROTOCOL } from '../lib/importLink'
import { isTauri } from '../lib/platform'
import BrandLabel from './BrandLabel'
import { LinkIcon } from './icons'

interface HelpModalProps {
  isFavoriteCollectionOverview?: boolean
  onClose: () => void
}

function useIsMobile() {
  const [isMobile, setIsMobile] = useState(window.innerWidth < 640)
  useEffect(() => {
    const onResize = () => setIsMobile(window.innerWidth < 640)
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])
  return isMobile
}

export default function HelpModal({ isFavoriteCollectionOverview = false, onClose }: HelpModalProps) {
  const isMobile = useIsMobile()
  const modalRef = useRef<HTMLDivElement>(null)
  useCloseOnEscape(true, onClose)
  usePreventBackgroundScroll(true, modalRef)

  return createPortal(
    <div
      data-no-drag-select
      className="fixed inset-0 z-[100] flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div className="absolute inset-0 bg-black/30 backdrop-blur-sm animate-overlay-in" />
      <div
        ref={modalRef}
        className="relative z-10 w-full max-w-md rounded-3xl border border-white/50 bg-white/95 p-5 shadow-2xl ring-1 ring-black/5 animate-modal-in dark:border-white/[0.08] dark:bg-gray-900/95 dark:ring-white/10 flex flex-col max-h-[85vh] custom-scrollbar"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-5 flex items-center justify-between gap-4">
          <h3 className="text-base font-semibold text-gray-800 dark:text-gray-100 flex items-center gap-2">
            <svg className="w-5 h-5 text-blue-500" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24">
              <circle cx="12" cy="12" r="10" />
              <path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" />
              <path d="M12 17h.01" />
            </svg>
            {tr('操作指南')}
          </h3>
          <div className="flex items-center gap-3">
            <button
              onClick={onClose}
              className="rounded-full p-1 text-gray-400 transition hover:bg-gray-100 hover:text-gray-600 dark:hover:bg-white/[0.06] dark:hover:text-gray-200"
              aria-label={tr('关闭')}
            >
              <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto overscroll-contain text-sm text-gray-600 dark:text-gray-300 space-y-6 custom-scrollbar pr-2 [scrollbar-gutter:stable]">
          <section>
            <h4 className="mb-3 text-sm font-medium text-gray-800 dark:text-gray-200">{tr('参考图')}</h4>
            <p>{tr('参考图数量上限按模型和服务商确定。超限图片会保留并置灰，悬浮或长按可查看原因；提交前请移除超限图片或切换模型。')}</p>
            <p className="mt-2">{tr('图片较多时可在参考图区上下滚动；移动端横向起拖可调整顺序。')}</p>
            <p className="mt-2">{tr('不支持遮罩的模型或输出格式点击“编辑图片”会直接进入画板。切换后若已有遮罩，遮罩图会置灰，悬浮或长按可查看原因；预览右侧会显示“移除遮罩”，移除后恢复“编辑图片”；也可切回支持的模型或输出格式。')}</p>
          </section>
          {isFavoriteCollectionOverview ? (
            <>
              <section>
                <h4 className="mb-4 text-sm font-medium text-gray-800 dark:text-gray-200 flex items-center gap-1.5">
                  <svg className="w-4 h-4 text-gray-400 dark:text-gray-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h7" />
                  </svg>
                  {tr('多选收藏夹')}
                </h4>
                <div className="space-y-4">
                  {isMobile ? (
                    <p>{tr('在收藏夹卡片上')}<strong className="text-blue-500 dark:text-blue-400 font-medium">{tr('左右滑动')}</strong>{tr('即可选中或取消选中该卡片。')}</p>
                  ) : (
                    <ul className="list-disc pl-4 space-y-2">
                      <li>{tr('使用鼠标在空白处')}<strong className="text-blue-500 dark:text-blue-400 font-medium">{tr('拖拽框选')}</strong>{tr('收藏夹卡片。')}</li>
                      <li>{tr('按住')} <kbd className="px-1.5 py-0.5 rounded-md bg-gray-100 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-xs font-sans">Ctrl</kbd> {tr('或')} <kbd className="px-1.5 py-0.5 rounded-md bg-gray-100 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-xs font-sans">⌘</kbd> {tr('并点击卡片，可添加或移除单项。')}</li>
                      <li>{tr('再次框选已选中的卡片会将其取消选中。')}</li>
                      <li>{tr('点击卡片外任意空白处可取消所有选择。')}</li>
                    </ul>
                  )}
                </div>
              </section>
              <section>
                <h4 className="mb-4 text-sm font-medium text-gray-800 dark:text-gray-200 flex items-center gap-1.5">
                  <svg className="w-4 h-4 text-gray-400 dark:text-gray-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                  </svg>
                  {tr('批量操作')}
                </h4>
                <div className="space-y-4">
                  <p>{tr('选中一个或多个收藏夹后，页面底部会出现操作栏，支持')}<strong className="text-gray-500 dark:text-gray-400 font-medium">{tr('取消选择')}</strong>{tr('、')}<strong className="text-blue-500 dark:text-blue-400 font-medium">{tr('全选收藏夹')}</strong>{tr('、')}<strong className="text-purple-500 dark:text-purple-400 font-medium">{tr('反选收藏夹')}</strong>{tr('、')}<strong className="text-green-500 dark:text-green-400 font-medium">{tr('下载选中')}</strong>{tr('，和')}<strong className="text-red-500 dark:text-red-400 font-medium">{tr('删除选中')}</strong>{tr('。')}</p>
                </div>
              </section>
            </>
          ) : isMobile ? (
            <>
              <section>
                <h4 className="mb-4 text-sm font-medium text-gray-800 dark:text-gray-200 flex items-center gap-1.5">
                  <svg className="w-4 h-4 text-gray-400 dark:text-gray-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h7" />
                  </svg>
                  {tr('多选任务')}
                </h4>
                <div className="space-y-4">
                  <p>{tr('在历史任务卡片上')}<strong className="text-blue-500 dark:text-blue-400 font-medium">{tr('左右滑动')}</strong>{tr('即可选中或取消选中该卡片。')}</p>
                </div>
              </section>
              <section>
                <h4 className="mb-4 text-sm font-medium text-gray-800 dark:text-gray-200 flex items-center gap-1.5">
                  <svg className="w-4 h-4 text-gray-400 dark:text-gray-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                  </svg>
                  {tr('批量操作')}
                </h4>
                <div className="space-y-4">
                  <p>{tr('选中一个或多个任务后，页面底部会出现操作栏，支持')}<strong className="text-gray-500 dark:text-gray-400 font-medium">{tr('取消选择')}</strong>{tr('、')}<strong className="text-blue-500 dark:text-blue-400 font-medium">{tr('全选任务')}</strong>{tr('、')}<strong className="text-purple-500 dark:text-purple-400 font-medium">{tr('反选任务')}</strong>{tr('、')}<strong className="text-yellow-500 dark:text-yellow-400 font-medium">{tr('编辑收藏夹')}</strong>{tr('、')}<strong className="text-green-500 dark:text-green-400 font-medium">{tr('下载选中')}</strong>{tr('，和')}<strong className="text-red-500 dark:text-red-400 font-medium">{tr('删除选中')}</strong>{tr('。')}</p>
                </div>
              </section>
            </>
          ) : (
            <>
              <section>
                <h4 className="mb-4 text-sm font-medium text-gray-800 dark:text-gray-200 flex items-center gap-1.5">
                  <svg className="w-4 h-4 text-gray-400 dark:text-gray-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h7" />
                  </svg>
                  {tr('多选任务')}
                </h4>
                <div className="space-y-4">
                  <ul className="list-disc pl-4 space-y-2">
                    <li>{tr('使用鼠标在空白处')}<strong className="text-blue-500 dark:text-blue-400 font-medium">{tr('拖拽框选')}</strong>{tr('。')}</li>
                    <li>{tr('按住')} <kbd className="px-1.5 py-0.5 rounded-md bg-gray-100 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-xs font-sans">Ctrl</kbd> {tr('或')} <kbd className="px-1.5 py-0.5 rounded-md bg-gray-100 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-xs font-sans">⌘</kbd> {tr('并点击卡片，可添加或移除单项。')}</li>
                    <li>{tr('再次框选已选中的卡片会将其取消选中。')}</li>
                    <li>{tr('点击卡片外任意空白处可取消所有选择。')}</li>
                  </ul>
                </div>
              </section>
              <section>
                <h4 className="mb-4 text-sm font-medium text-gray-800 dark:text-gray-200 flex items-center gap-1.5">
                  <svg className="w-4 h-4 text-gray-400 dark:text-gray-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                  </svg>
                  {tr('批量操作')}
                </h4>
                <div className="space-y-4">
                  <p>{tr('选中一个或多个任务后，页面底部会出现操作栏，支持')}<strong className="text-gray-500 dark:text-gray-400 font-medium">{tr('取消选择')}</strong>{tr('、')}<strong className="text-blue-500 dark:text-blue-400 font-medium">{tr('全选任务')}</strong>{tr('、')}<strong className="text-purple-500 dark:text-purple-400 font-medium">{tr('反选任务')}</strong>{tr('、')}<strong className="text-yellow-500 dark:text-yellow-400 font-medium">{tr('编辑收藏夹')}</strong>{tr('、')}<strong className="text-green-500 dark:text-green-400 font-medium">{tr('下载选中')}</strong>{tr('，和')}<strong className="text-red-500 dark:text-red-400 font-medium">{tr('删除选中')}</strong>{tr('。')}</p>
                </div>
              </section>
            </>
          )}
          {isTauri && (
            <section>
              <h4 className="mb-4 text-sm font-medium text-gray-800 dark:text-gray-200 flex items-center gap-1.5">
                <LinkIcon className="w-4 h-4 text-gray-400 dark:text-gray-500" />
                {tr('导入配置链接')}
              </h4>
              <ul className="list-disc pl-4 space-y-2">
                <li>{tr('在浏览器或其他地方')}<strong className="text-blue-500 dark:text-blue-400 font-medium">{tr('复制导入链接')}</strong>{tr('后切回客户端，客户端会提示导入，确认后才会导入。')}</li>
                <li>{tr('安装版可通过')} <code className="rounded bg-gray-100 px-1 py-0.5 text-[0.85em] text-gray-700 dark:bg-white/[0.06] dark:text-gray-200">{DEEP_LINK_PROTOCOL}//</code> {tr('链接打开')} <BrandLabel text="APIOAI-ART" />{tr('并导入配置。')}</li>
              </ul>
            </section>
          )}
        </div>

      </div>
    </div>,
    document.body
  )
}
