import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { normalizeSettings } from './apiProfiles'
import { collectionDisplayName, profileDisplayName, setUiLanguage, t, uiMessage } from './i18n'
import { customProviderPrompt } from './settingsCustomProvider'

describe('界面语言', () => {
  beforeEach(() => setUiLanguage('en'))
  afterEach(() => setUiLanguage('zh-CN'))

  it('翻译带参数的文案，保留名称中的占位符、标点和中文', () => {
    expect(t('已取消导出，已{0}的 {1} 个分卷不完整，可以删除', 'download', 2)).toContain('2 incomplete volumes from this download')
    expect(t('已复制 {0} / {1}（{2}%）', '{1}中文', '200 MB', 50)).toBe('Copied {1}中文 of 200 MB (50%)')
    expect(t('{0} 张参考图', 1)).toBe('1 reference image')
    expect(t('{0} 张参考图', 5)).toBe('5 reference images')
  })

  it('兼容保存的错误和原生消息，保留外部服务返回的详情', () => {
    expect(uiMessage('请先完善请求 API 配置：缺少 API Key')).toBe('Complete the API profile first: API key is required')
    expect(uiMessage('原数据目录：F:\\我的项目\n默认目录：D:\\图片')).toBe('Original data folder: F:\\我的项目\nDefault folder: D:\\图片')
    expect(uiMessage('服务商内部原文\n提示：当前使用的 API 可能不支持流式传输，请尝试关闭「流式传输」功能。')).toBe('服务商内部原文\nThis endpoint may not support streaming. Try turning streaming off.')
  })

  it('仅翻译出厂渠道和收藏夹的原始名称', () => {
    expect(profileDisplayName({ id: 'default-openai', name: '默认' })).toBe('Default')
    expect(profileDisplayName({ id: 'apioai-direct', name: 'APIOAI 直连（推荐）' })).toBe(t('APIOAI 直连（推荐）'))
    expect(profileDisplayName({ id: 'apioai-direct', name: '我的线路' })).toBe('我的线路')
    expect(profileDisplayName({ id: 'mine', name: 'APIOAI 标准' })).toBe('APIOAI 标准')
    expect(collectionDisplayName({ id: '__default_favorites__', name: '默认' })).toBe('Default')
    expect(collectionDisplayName({ id: 'mine', name: '默认' })).toBe('默认')
  })

  it('提供三份可解析的英文服务商示例', () => {
    const prompt = customProviderPrompt()
    expect(prompt).not.toMatch(/[\u3400-\u9fff]/)
    const manifests = prompt.split('\n').filter((line) => line.startsWith('{"customProviders"')).map((line) => JSON.parse(line))
    expect(manifests).toHaveLength(3)
    for (const entry of manifests) expect(entry.profiles[0].provider).toBe(entry.customProviders[0].id)
  })

  it('旧配置和未知语言回退为中文', () => {
    expect(normalizeSettings({}).uiLanguage).toBe('zh-CN')
    expect(normalizeSettings({ uiLanguage: 'de' }).uiLanguage).toBe('zh-CN')
    expect(normalizeSettings({ uiLanguage: 'en' }).uiLanguage).toBe('en')
    setUiLanguage('zh-CN')
    expect(t('已复制 {0} / {1}（{2}%）', '1 MB', '2 MB', 50)).toBe('已复制 1 MB / 2 MB（50%）')
    expect(uiMessage('原因：缺少 API Key')).toBe('原因：缺少 API Key')
  })
})
