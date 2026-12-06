import english from '../locales/en.json'
import { getGalleryChannel } from './galleryChannels'

export type UiLanguage = 'zh-CN' | 'en'
export let uiLanguage: UiLanguage = 'zh-CN'
const catalog = new Map(Object.entries(english))

export function setUiLanguage(language: UiLanguage) {
  uiLanguage = language
}

/** 参数可以是模型名、路径或用户输入，只替换占位符，不翻译参数。 */
export function t(source: string, ...values: unknown[]): string {
  let text = uiLanguage === 'en' ? catalog.get(source) ?? source : source
  if (uiLanguage === 'en' && text.includes('(s)')) {
    text = text.replace(/(\{(\d+)\}\*{0,2} [\w -]+)\(s\)/g, (_, phrase, index) =>
      Number(values[index]) === 1 ? phrase : phrase + 's')
  }
  if (!values.length) return text
  return text.replace(/\{(\d+)\}/g, (token, index) => index < values.length ? String(values[index]) : token)
}

// 已保存的任务错误和原生消息使用原文。优先匹配固定文本最多的格式，保留插入的外部内容。
const formats = Array.from(catalog.keys())
  .filter((key) => key.includes('{0}') && !/\}\{/.test(key))
  .map((key) => ({ key, parts: key.split(/\{\d+\}/g) }))
  .filter(({ parts }) => parts.join('').trim().length > 2)
  .sort((a, b) => b.parts.join('').length - a.parts.join('').length)

// 只有这些消息的参数本身是应用说明；其他参数（例如路径和服务商名称）按原文显示。
const nestedReasons = new Set([
  '原因：{0}', '请先完善请求 API 配置：{0}',
  '图像模型 API 配置不完整：{0}', '文本模型 API 配置不完整：{0}', '数据目录位于不支持的位置。{0}',
  '图片已生成，但因服务商未允许跨域，图片链接下载失败。{0}',
])

export function uiMessage(source: string): string {
  if (uiLanguage !== 'en' || !/[\u3400-\u9fff]/.test(source)) return source
  const literal = catalog.get(source)
  if (literal !== undefined) return literal
  const hint = source.indexOf('\n提示：')
  if (hint > 0) return uiMessage(source.slice(0, hint)) + '\n' + uiMessage(source.slice(hint + 1))
  if (source.startsWith('提示：请求立即失败，可能原因：\n')) {
    const [, first, ...rest] = source.split('\n')
    const heading = t('提示：请求立即失败，可能原因：\n' + first + '{0}{1}', '', '').trimEnd()
    return heading + rest.map((line) => uiMessage('\n' + line)).join('')
  }
  for (const { key, parts } of formats) {
    if (!source.startsWith(parts[0]) || !source.endsWith(parts[parts.length - 1])) continue
    const values: string[] = []
    let pos = parts[0].length
    for (let i = 1; i < parts.length; i++) {
      const end = i === parts.length - 1 ? source.length - parts[i].length : source.indexOf(parts[i], pos)
      if (end < pos) break
      values.push(source.slice(pos, end))
      pos = end + parts[i].length
    }
    if (values.length === parts.length - 1) {
      const nested = nestedReasons.has(key) || key.startsWith('提示：请求等待')
      return t(key, ...(nested ? values.map(uiMessage) : values))
    }
  }
  return source
}

export function profileDisplayName(profile: { id: string; name: string }): string {
  if ((profile.id === 'default-openai' && profile.name === '默认') ||
      getGalleryChannel(profile.id)?.name === profile.name) return t(profile.name)
  return profile.name
}

export function collectionDisplayName(collection: { id: string; name: string }): string {
  return collection.id === '__default_favorites__' && collection.name === '默认' ? t('默认') : collection.name
}
