import { lazy, memo, Suspense, useState, type ComponentProps } from 'react'
import type { Components, ExtraProps, StreamdownTranslations } from 'streamdown'
import { t as tr, uiLanguage } from '../lib/i18n'

type MarkdownRendererProps = { content: string; className?: string }

const allowedUrlProtocols = new Set(['http:', 'https:', 'mailto:', 'tel:'])

// 配置说明中的图片直接显示，地址由 urlTransform 和渲染器校验。
function MarkdownImage({ node: _node, src, onError, ...props }: ComponentProps<'img'> & ExtraProps) {
  const [failedSrc, setFailedSrc] = useState<typeof src>()
  if (!src) return null
  if (failedSrc === src) return <span className="text-muted-foreground text-xs italic">{tr('图片不可用')}</span>
  return (
    <img
      {...props}
      src={src}
      onError={(event) => {
        setFailedSrc(src)
        onError?.(event)
      }}
    />
  )
}

function safeUrl(url: string) {
  try {
    const parsed = new URL(url, window.location.origin)
    return allowedUrlProtocols.has(parsed.protocol) ? url : '#blocked'
  } catch {
    return '#blocked'
  }
}

const markdownComponents: Components = {
  a({ children, href, node: _node, ...props }) {
    const shouldOpenBlank = Boolean(href && href !== '#blocked')
    return (
      <a
        {...props}
        href={href}
        rel={shouldOpenBlank ? 'noreferrer' : undefined}
        target={shouldOpenBlank ? '_blank' : undefined}
      >
        {children}
      </a>
    )
  },
  img: MarkdownImage,
}

const translations: Partial<StreamdownTranslations> = {
  copied: '已复制',
  copyCode: '复制代码',
  copyLink: '复制链接',
  copyTable: '复制表格',
  copyTableAsCsv: '复制为 CSV',
  copyTableAsMarkdown: '复制为 Markdown',
  copyTableAsTsv: '复制为 TSV',
  downloadFile: '下载文件',
  downloadImage: '下载图片',
  downloadTable: '下载表格',
  downloadTableAsCsv: '下载为 CSV',
  downloadTableAsMarkdown: '下载为 Markdown',
  externalLinkWarning: '即将打开外部链接',
  imageNotAvailable: '图片不可用',
  openExternalLink: '打开外部链接',
  openLink: '打开链接',
  tableFormatCsv: 'CSV',
  tableFormatMarkdown: 'Markdown',
  tableFormatTsv: 'TSV',
  viewFullscreen: '全屏查看',
}

function PlainText({ content, className = '' }: MarkdownRendererProps) {
  return <div className={`markdown-renderer whitespace-pre-wrap ${className}`.trim()} dir="auto">{content}</div>
}

// 配置说明按需加载，始终使用渲染器默认的 HTML 清洗规则。
const Description = lazy(async () => {
  try {
    const [{ Streamdown }, { createMathPlugin }] = await Promise.all([import('streamdown'), import('@streamdown/math')])
    const math = createMathPlugin({ errorColor: 'var(--muted-foreground)', singleDollarTextMath: true })
    return { default: ({ content, className = '' }: MarkdownRendererProps) => (
      <Streamdown
        className={`markdown-renderer ${className}`.trim()}
        components={markdownComponents}
        controls={{ code: { copy: true, download: false }, mermaid: false, table: { copy: true, download: false, fullscreen: true } }}
        dir="auto"
        lineNumbers={false}
        mode="static"
        parseIncompleteMarkdown={false}
        plugins={{ math }}
        translations={uiLanguage === 'en' ? undefined : translations}
        urlTransform={safeUrl}
      >
        {content}
      </Streamdown>
    ) }
  } catch (err) {
    console.warn('说明渲染组件加载失败', err)
    return { default: PlainText }
  }
})

export default memo(function MarkdownRenderer(props: MarkdownRendererProps) {
  return <Suspense fallback={<PlainText {...props} />}><Description {...props} /></Suspense>
})
