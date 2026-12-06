import { useEffect, useImperativeHandle, useMemo, useRef, useState, type Ref } from 'react'
import type { AgentChat, InputImage } from '../types'
import { genId, useStore } from '../store'
import { getAgentImageProfile, getAgentModelGroups } from '../lib/agentImageProfile'
import { useCloseOnEscape } from '../hooks/useCloseOnEscape'
import { useModelCatalog } from '../hooks/useModelCatalog'
import { usePopoverDismiss } from '../hooks/usePopoverDismiss'
import { useVisibleTasks } from '../hooks/usePrivacyMode'
import { agentConnectionError } from '../lib/agentChatApi'
import { agentTurnImages } from '../lib/agentHistory'
import { branchAgentChat, deleteAgentChat, sendAgentTurn, stopAgentChat } from '../lib/agentSession'
import { toApiInputImageDataUrl } from '../lib/canvasImage'
import { fileToDataUrl } from '../lib/dataUrl'
import { hashDataUrl } from '../lib/db'
import { t as tr, uiMessage } from '../lib/i18n'
import { ensureImageCached, ensureImageThumbnailCached, subscribeImageThumbnail } from '../lib/imageCache'
import { isImageOnlyModelId } from '../lib/imageModels'
import { ChevronLeftIcon, CloseIcon, HistoryIcon, PlusIcon, SparklesIcon, TrashIcon } from './icons'
import ModelPicker from './input/ModelPicker'
import { TooltipButton } from './TooltipButton'

interface Draft { text: string; images: InputImage[] }
const emptyDraft: Draft = { text: '', images: [] }
const quietButton = 'inline-flex h-8 items-center justify-center gap-1.5 rounded-lg px-2 text-xs text-gray-600 hover:bg-black/5 disabled:opacity-40 dark:text-gray-300 dark:hover:bg-white/10'

function ChatImage({ id, label, onReference, onOpen }: { id: string; label: string; onReference: () => void; onOpen: () => void }) {
  const [src, setSrc] = useState('')
  useEffect(() => {
    let active = true
    const unsubscribe = subscribeImageThumbnail(id, (thumbnail) => setSrc(thumbnail.src))
    void ensureImageThumbnailCached(id).then((thumbnail) => {
      if (active && thumbnail) setSrc(thumbnail.src)
    }).catch((err) => console.warn('读取对话缩略图失败', err))
    return () => {
      active = false
      unsubscribe()
    }
  }, [id])
  return (
    <figure className="w-28 overflow-hidden rounded-xl border border-black/10 bg-white dark:border-white/10 dark:bg-gray-900 sm:w-40">
      <button type="button" className="block aspect-[4/3] w-full bg-black/[0.03] dark:bg-white/5" aria-label={tr('查看{0}', label)} onClick={onOpen}>
        {src && <img className="h-full w-full object-contain" src={src} alt={label} />}
      </button>
      <figcaption className="flex flex-wrap items-center justify-between gap-1 px-2 py-1.5 text-[11px] text-gray-500">
        {label}
        <button type="button" onClick={onReference} aria-label={tr('引用{0}', label)} className="text-blue-600 dark:text-blue-400">{tr('引用')}</button>
      </figcaption>
    </figure>
  )
}

export interface AgentWorkspaceHandle { addGalleryImage: (id: string) => void }

export default function AgentWorkspace({ active, ref, onOpenGallery }: { active: boolean; ref: Ref<AgentWorkspaceHandle>; onOpenGallery: () => void }) {
  const allChats = useStore((s) => s.agentChats)
  const privacy = useStore((s) => s.privacyMode)
  const settings = useStore((s) => s.settings)
  const setShowSettings = useStore((s) => s.setShowSettings)
  const showToast = useStore((s) => s.showToast)
  const openImage = useStore((s) => s.setLightboxImageId)
  const openTask = useStore((s) => s.setDetailTaskId)
  const confirm = useStore((s) => s.setConfirmDialog)
  const tasks = useVisibleTasks()
  const api = settings.agentApi
  const configError = agentConnectionError(api)
  const textCatalog = useModelCatalog(api.apiKey ? { baseUrl: api.baseUrl, apiKey: api.apiKey, useProxy: false } : undefined)
  const textGroups = useMemo(() => {
    if (!api.apiKey) return []
    const available = textCatalog.catalog.status === 'ready' ? textCatalog.catalog.ids.filter((model) => !isImageOnlyModelId(model)) : []
    const models = [...new Set([api.textModel, ...available].filter(Boolean))]
    return [{ profileId: '', name: 'Agent API', providerLabel: 'OpenAI', models }]
  }, [api.apiKey, api.textModel, textCatalog.catalog])
  const imageProfile = useMemo(() => getAgentImageProfile(settings), [settings])
  const imageGroups = useMemo(() => getAgentModelGroups(settings), [settings])
  const setSettings = useStore((s) => s.setSettings)
  const taskMap = useMemo(() => new Map(tasks.map((task) => [task.id, task])), [tasks])
  const chats = useMemo(() => allChats.filter((item) => !privacy?.hiddenAgentChatIds?.has(item.id)).sort((a, b) => b.updatedAt - a.updatedAt), [allChats, privacy])
  const [id, select] = useState(() => chats[0]?.id ?? genId())
  const [historyOpen, setHistoryOpen] = useState(false)
  const [drafts, setDrafts] = useState<Record<string, Draft>>({})
  const [loading, setLoading] = useState(0)
  const draft = drafts[id] ?? emptyDraft
  const chat = chats.find((item) => item.id === id)
  const last = chat?.turns[chat.turns.length - 1]
  const running = last?.status === 'running'
  const history = useRef<HTMLElement>(null)
  const historyToggle = useRef<HTMLButtonElement>(null)
  const scroller = useRef<HTMLDivElement>(null)
  const follow = useRef(true)
  const input = useRef<HTMLTextAreaElement>(null)
  const file = useRef<HTMLInputElement>(null)
  const sources = useRef<HTMLDivElement>(null)
  const [sourcesOpen, setSourcesOpen] = useState(false)
  usePopoverDismiss(sourcesOpen, [sources], () => setSourcesOpen(false))
  useImperativeHandle(ref, () => ({
    addGalleryImage(imageId) {
      setHistoryOpen(false)
      void attach([ensureImageCached(imageId)])
    },
  }))

  useEffect(() => { follow.current = true }, [id])
  useEffect(() => {
    if (active && follow.current && scroller.current) scroller.current.scrollTop = scroller.current.scrollHeight
  }, [active, id, chat, taskMap, historyOpen])

  function focusHistory() {
    const button = history.current?.querySelector<HTMLButtonElement>('button[aria-current="true"]') ?? history.current?.querySelector('button')
    button?.focus()
  }

  function closeHistory() {
    setHistoryOpen(false)
    requestAnimationFrame(() => historyToggle.current?.focus())
  }

  useCloseOnEscape(active && historyOpen, closeHistory)

  function updateDraft(update: (current: Draft) => Draft) {
    setDrafts((current) => ({ ...current, [id]: update(current[id] ?? emptyDraft) }))
  }

  async function attach(sources: Array<Promise<string | undefined>>) {
    if (!sources.length) return
    setLoading((n) => n + 1)
    try {
      const images = await Promise.all(sources.map(async (source) => {
        const original = await source
        if (!original) throw new Error('图片已不存在')
        const dataUrl = await toApiInputImageDataUrl(original)
        return { id: await hashDataUrl(dataUrl), dataUrl }
      }))
      updateDraft((current) => ({ ...current, images: [...new Map([...current.images, ...images].map((image) => [image.id, image])).values()] }))
      input.current?.focus()
    } catch (error) {
      showToast(uiMessage(error instanceof Error ? error.message : String(error)), 'error')
    } finally {
      setLoading((n) => n - 1)
    }
  }

  function attachFiles(files: FileList) {
    void attach(Array.from(files).filter((item) => item.type.startsWith('image/')).map(fileToDataUrl))
  }

  function send() {
    if (running || loading || !draft.text.trim()) return
    if (configError) {
      setShowSettings(true, 'agent')
      return
    }
    follow.current = true
    updateDraft(() => emptyDraft)
    void sendAgentTurn(id, draft.text, draft.images).catch((error) => {
      updateDraft((current) => current.text || current.images.length ? current : draft)
      showToast(uiMessage(error instanceof Error ? error.message : String(error)), 'error')
    })
  }

  function remove(target: AgentChat) {
    confirm({
      title: tr('删除对话'), message: tr('删除「{0}」的对话记录？生成的图片仍可在画廊查看。', target.title),
      confirmText: tr('删除'), tone: 'danger', awaitAction: true,
      action: async () => {
        try {
          await deleteAgentChat(target.id)
        } catch (error) {
          showToast(uiMessage(error instanceof Error ? error.message : String(error)), 'error')
        }
        const remaining = useStore.getState().agentChats
        if (remaining.some((item) => item.id === target.id)) return false
        setDrafts((current) => {
          const next = { ...current }
          delete next[target.id]
          return next
        })
        const nextChat = chats.find((item) => remaining.some((saved) => saved.id === item.id))
        const nextId = nextChat?.id ?? genId()
        select((current) => current === target.id ? nextId : current)
        if (historyOpen && !nextChat) closeHistory()
        else requestAnimationFrame(focusHistory)
      },
    })
  }

  return (
    <main aria-label="Agent" className="mx-auto flex h-[calc(100dvh-var(--header-height))] min-h-0 max-w-[108rem] px-[var(--gallery-gutter)] text-gray-800 dark:text-gray-100">
      <aside ref={history} id="agent-history" aria-label={tr('历史对话')}
        className={`${historyOpen ? 'flex' : 'hidden'} min-h-0 w-full shrink-0 flex-col gap-4 py-5 md:flex md:w-[clamp(12rem,19vw,20rem)] md:border-r md:border-black/[0.07] md:pr-4 dark:md:border-white/10`}>
        <div className="flex shrink-0 items-center gap-2">
          <button type="button" onClick={() => {
            select(genId())
            setHistoryOpen(false)
            requestAnimationFrame(() => input.current?.focus())
          }} className="flex flex-1 items-center justify-center gap-2 rounded-xl border border-black/10 py-2 text-sm font-medium hover:bg-black/[0.04] dark:border-white/15 dark:hover:bg-white/5">
            <PlusIcon className="h-4 w-4" />{tr('新建对话')}
          </button>
          <button type="button" onClick={closeHistory} className={`${quietButton} md:hidden`}>
            <ChevronLeftIcon className="h-4 w-4" />{tr('返回对话')}
          </button>
        </div>
        <ul className="custom-scrollbar min-h-0 space-y-1 overflow-y-auto">
          {chats.map((item) => <li key={item.id} className={`group flex items-center rounded-lg pr-1 ${id === item.id
            ? 'bg-blue-50 text-blue-700 dark:bg-blue-400/10 dark:text-blue-300'
            : 'hover:bg-black/[0.04] focus-within:bg-black/[0.04] dark:hover:bg-white/5 dark:focus-within:bg-white/5'}`}>
            <button type="button" aria-current={id === item.id || undefined} onClick={() => {
              select(item.id)
              if (historyOpen) closeHistory()
            }} className="min-w-0 flex-1 truncate rounded-lg px-3 py-2 text-left text-sm focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-400">{item.title}</button>
            <TooltipButton tooltip={tr('删除对话')} ariaLabel={tr('删除对话「{0}」', item.title)} disabled={item.turns[item.turns.length - 1]?.status === 'running'}
              wrapperClassName={`relative inline-flex shrink-0 ${id === item.id ? '' : '[@media(hover:hover)]:opacity-0 group-hover:opacity-100 group-focus-within:opacity-100'}`}
              className="flex h-8 w-8 items-center justify-center rounded-md text-gray-400 enabled:hover:bg-red-50 enabled:hover:text-red-600 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-400 disabled:opacity-40 dark:enabled:hover:bg-red-400/10 dark:enabled:hover:text-red-400"
              onClick={() => remove(item)}><TrashIcon className="h-4 w-4" /></TooltipButton>
          </li>)}
        </ul>
      </aside>
      <div className={`${historyOpen ? 'hidden' : 'flex'} min-h-0 min-w-0 flex-1 flex-col md:flex md:pl-6`}>
        <div ref={scroller} role="region" aria-label={chat?.title ?? tr('新对话')} onScroll={(event) => {
          const el = event.currentTarget
          follow.current = el.scrollHeight - el.clientHeight - el.scrollTop < 80
        }} className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
          {!chat?.turns.length ? <div className="mx-auto flex h-full max-w-lg flex-col items-center justify-center gap-3 p-5 text-center">
            <SparklesIcon className="h-8 w-8 text-blue-500" />
            <h2 className="text-xl font-semibold">{tr('对话生图')}</h2>
            <p className="text-sm leading-6 text-gray-500">{tr('描述你想画的图，或上传参考图。生成后可以接着说「把第二张的背景换成蓝色」。')}</p>
          </div> : <div className="mx-auto max-w-5xl space-y-7 py-5" data-selectable-text>
            {chat.turns.map((turn, index) => {
              const refs = agentTurnImages(turn, index, taskMap)
              const outputs = refs.filter((image) => image.taskId)
              return <article key={turn.id} className="space-y-3">
                <p className="ml-auto w-fit max-w-[88%] whitespace-pre-wrap break-words rounded-2xl bg-blue-50 px-4 py-2.5 text-sm leading-6 dark:bg-blue-400/10">{turn.prompt}</p>
                {!!refs.length && <div className="flex flex-wrap gap-2">
                  {refs.map((image, i) => {
                    const label = image.taskId ? tr('图 {0}', outputs.indexOf(image) + 1) : tr('参考图 {0}', i + 1)
                    return <ChatImage key={image.ref + image.imageId} id={image.imageId} label={label}
                      onReference={() => void attach([ensureImageCached(image.imageId)])}
                      onOpen={() => openImage(image.imageId, refs.map((ref) => ref.imageId))} />
                  })}
                </div>}
                {turn.taskIds.map((taskId) => {
                  const task = taskMap.get(taskId)
                  if (!task || task.status === 'done') return null
                  return <button type="button" key={taskId} onClick={() => openTask(taskId)} className="block max-w-full truncate text-xs text-blue-600 dark:text-blue-400">
                    {task.error ? uiMessage(task.error) : tr('生成中')}
                  </button>
                })}
                {turn.reply && <p className="whitespace-pre-wrap break-words text-sm leading-6">{turn.reply}</p>}
                {turn.error && <p role="alert" className="whitespace-pre-wrap break-words text-sm text-red-600 dark:text-red-400">{uiMessage(turn.error)}</p>}
                {turn.status === 'running' ? <p role="status" className="text-xs text-gray-500">{tr('Agent 处理中…')}</p> :
                  <div className="flex items-center gap-2 text-xs text-gray-500">
                    {turn.status === 'stopped' && <span role="status">{tr('已停止')}</span>}
                    <button type="button" className="hover:underline" onClick={() => void branchAgentChat(chat, index).then(select).catch((err) => showToast(String(err), 'error'))}>{tr('从此处分支')}</button>
                  </div>}
              </article>
            })}
          </div>}
        </div>
        <div className="mx-auto w-full max-w-5xl shrink-0 py-3" onDragOver={(event) => event.preventDefault()} onDrop={(event) => { event.preventDefault(); attachFiles(event.dataTransfer.files) }}>
          {configError && <p role="status" className="mb-2 text-xs text-gray-500 dark:text-gray-400">{uiMessage(configError)}</p>}
          <div className="rounded-2xl border border-black/10 bg-white p-3 shadow-sm focus-within:border-blue-400 dark:border-white/15 dark:bg-gray-900">
            {!!draft.images.length && <div className="mb-2 flex max-h-24 flex-wrap gap-2 overflow-y-auto">
              {draft.images.map((image, i) => <button key={image.id} type="button" aria-label={tr('移除参考图 {0}', i + 1)} className="relative" onClick={() => updateDraft((value) => ({ ...value, images: value.images.filter((item) => item.id !== image.id) }))}>
                <img src={image.dataUrl} alt={tr('参考图 {0}', i + 1)} className="h-12 w-12 rounded-lg object-cover" /><CloseIcon className="absolute right-0 top-0 h-4 w-4 rounded-full bg-black/70 p-0.5 text-white" />
              </button>)}
            </div>}
            <textarea ref={input} value={draft.text} rows={2} onChange={(event) => { const text = event.target.value; updateDraft((value) => ({ ...value, text })) }}
              aria-label={tr('发送给 Agent 的消息')} placeholder={tr('描述或修改图片…')}
              onPaste={(event) => { if (event.clipboardData.files.length) { event.preventDefault(); attachFiles(event.clipboardData.files) } }}
              onKeyDown={(event) => {
                if (!event.nativeEvent.isComposing && event.key === 'Enter' && !event.shiftKey && (event.ctrlKey || event.metaKey || settings.enterSubmit)) {
                  event.preventDefault()
                  send()
                }
              }} className="block w-full resize-none bg-transparent text-sm leading-6 outline-none" />
            <div className="mt-2 flex items-end gap-2 sm:items-center">
              <input type="file" ref={file} accept="image/*" multiple hidden onChange={(event) => {
                if (event.target.files) attachFiles(event.target.files)
                event.target.value = ''
              }} />
              <div className="flex shrink-0 flex-col gap-1.5 sm:flex-row">
                <button ref={historyToggle} type="button" aria-label={tr('历史对话')} aria-controls="agent-history" aria-expanded={historyOpen}
                  className={`${quietButton} md:hidden`} onClick={() => {
                    setHistoryOpen(true)
                    requestAnimationFrame(focusHistory)
                  }}><HistoryIcon className="h-4 w-4" /></button>
                <div ref={sources} className="relative">
                  <button type="button" className={quietButton} aria-label={tr('添加参考图')} aria-expanded={sourcesOpen} onClick={() => setSourcesOpen(!sourcesOpen)}>
                    <PlusIcon className="h-4 w-4" />
                  </button>
                  {sourcesOpen && <div className="absolute bottom-full left-0 z-40 mb-2 w-max min-w-36 rounded-xl border border-black/10 bg-white p-1 shadow-lg dark:border-white/10 dark:bg-gray-800"
                    onKeyDown={(event) => { if (event.key === 'Escape') sources.current?.querySelector('button')?.focus() }}>
                    <button type="button" className={`${quietButton} w-full justify-start`} onClick={() => { setSourcesOpen(false); file.current?.click() }}>{tr('上传图片')}</button>
                    <button type="button" className={`${quietButton} w-full justify-start`} onClick={() => {
                      setSourcesOpen(false)
                      onOpenGallery()
                      showToast(tr('打开画廊图片，选择「引用到 Agent」'), 'info')
                    }}>{tr('从画廊选图')}</button>
                  </div>}
                </div>
              </div>
              <div className="grid min-w-0 flex-1 gap-1.5 sm:flex sm:items-center">
                <ModelPicker label={tr('对话模型')} value={api.textModel} groups={textGroups} activeProfileId="" modelCatalog={textCatalog}
                  onChange={(_, textModel) => setSettings({ agentApi: { ...api, textModel } })}
                  onOpenSettings={() => setShowSettings(true, 'agent')} />
                <ModelPicker label={tr('生图模型')} value={imageProfile?.apiKey ? imageProfile.model : ''} groups={imageGroups} activeProfileId={api.imageProfileId}
                  onChange={(imageProfileId, model) => setSettings({ agentApi: {
                    ...api, imageProfileId, ...(imageProfileId ? { channelModel: model } : { imageModel: model }),
                  } })}
                  onOpenSettings={(imageProfileId) => {
                    if (api.imageProfileId !== imageProfileId) setSettings({ agentApi: { ...api, imageProfileId, channelModel: '' } })
                    setShowSettings(true, 'agent')
                  }} />
              </div>
              <button type="button" onClick={running ? () => stopAgentChat(id) : send} disabled={!running && (loading > 0 || !draft.text.trim())}
                className="shrink-0 rounded-lg bg-blue-600 px-3.5 py-1.5 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-40">
                {running ? tr('停止') : tr('发送')}
              </button>
            </div>
          </div>
        </div>
      </div>
    </main>
  )
}
