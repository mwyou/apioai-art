import { useRef, useState, type ChangeEvent, type FocusEvent, type KeyboardEvent } from 'react'
import { useDropdownLayout } from '../../hooks/useDropdownLayout'
import { useModelCatalog, type ModelCatalogConnection } from '../../hooks/useModelCatalog'
import { splitModelList } from '../../lib/apiProfiles'
import { DROPDOWN_PANEL_CLASS, DROPDOWN_SCROLL_CLASS } from '../../lib/dropdown'
import { t as tr, uiMessage } from '../../lib/i18n'
import { isImageOnlyModelId } from '../../lib/imageModels'
import { ChevronDownIcon, CollapseIcon, ExpandIcon } from '../icons'
import { TooltipButton } from '../TooltipButton'

interface Props {
  id: string
  label: string
  value: string
  multiple?: boolean
  textModelsOnly?: boolean
  selectedModel?: string
  disabled?: boolean
  connection?: ModelCatalogConnection
  onChange: (value: string) => void
  onCommit: (value: string, selectedModel?: string) => void
}

type Editor = HTMLInputElement | HTMLTextAreaElement

export default function ModelIdInput({ id, label, value, multiple, textModelsOnly, selectedModel = value, disabled, connection, onChange, onCommit }: Props) {
  const [expanded, setExpanded] = useState(false)
  const [open, setOpen] = useState(false)
  const [activeIndex, setActiveIndex] = useState(-1)
  const [editingPart, setEditingPart] = useState<number | null>(null)
  const anchor = useRef<HTMLDivElement>(null)
  const { catalog, canLoad, readModels } = useModelCatalog(disabled ? undefined : connection)
  const hasPicker = Boolean(connection) && !disabled
  const showList = hasPicker && open && catalog.status === 'ready'
  const parts = multiple ? value.split(/[,，]/) : [value]
  const query = editingPart === null ? '' : parts[editingPart]?.trim().toLowerCase() ?? ''
  const matches = catalog.status === 'ready' ? catalog.ids.filter((model) =>
    model.toLowerCase().includes(query) && (!textModelsOnly || !isImageOnlyModelId(model))) : []
  const listId = `${id}-options`
  const activeId = showList && matches[activeIndex] ? `${listId}-${activeIndex}` : undefined
  const { placement, menuMaxHeight } = useDropdownLayout(anchor, showList, activeId)

  const closeList = () => {
    setOpen(false)
    setActiveIndex(-1)
    setEditingPart(null)
  }

  const openPicker = (reload: boolean) => {
    anchor.current?.querySelector<Editor>('input, textarea')?.focus({ preventScroll: true })
    setEditingPart(null)
    setActiveIndex(-1)
    setOpen(true)
    if (reload || catalog.status !== 'ready') void readModels()
  }

  const choose = (model: string) => {
    if (multiple) {
      // 点开列表时追加模型；在逗号分隔的列表中输入时，只补全光标所在的模型。
      const next = [...parts]
      next.splice(editingPart ?? next.length, editingPart === null ? 0 : 1, model)
      onCommit(splitModelList(next.join(',')).join(', '), model)
    } else {
      onCommit(model, model)
    }
    closeList()
  }

  const handleKeyDown = (event: KeyboardEvent<Editor>) => {
    if (event.nativeEvent.isComposing) return
    if (catalog.status === 'ready' && (event.key === 'ArrowDown' || event.key === 'ArrowUp') && (!expanded || open)) {
      event.preventDefault()
      setOpen(true)
      setActiveIndex(event.key === 'ArrowDown'
        ? Math.min(activeIndex + 1, matches.length - 1)
        : activeIndex < 0 ? matches.length - 1 : Math.max(0, activeIndex - 1))
    } else if (event.key === 'Escape' && open) {
      event.preventDefault()
      event.stopPropagation()
      closeList()
    } else if (event.key === 'Enter') {
      event.preventDefault()
      event.stopPropagation()
      if (showList && matches[activeIndex]) choose(matches[activeIndex])
      else {
        onCommit(value)
        closeList()
      }
    }
  }

  const inputProps = {
    id, value, disabled,
    placeholder: tr('请填写或选择'),
    autoComplete: 'off',
    spellCheck: false,
    role: hasPicker ? 'combobox' : undefined,
    'aria-autocomplete': hasPicker ? 'list' as const : undefined,
    'aria-expanded': hasPicker ? showList : undefined,
    'aria-controls': showList ? listId : undefined,
    'aria-activedescendant': activeId,
    'aria-label': label,
    onChange: (event: ChangeEvent<Editor>) => {
      const input = event.currentTarget
      setEditingPart(multiple ? input.value.slice(0, input.selectionStart ?? input.value.length).split(/[,，]/).length - 1 : 0)
      setActiveIndex(-1)
      setOpen(catalog.status === 'ready' || catalog.status === 'loading')
      onChange(input.value.replace(/[\r\n]+/g, ' '))
    },
    onFocus: () => setOpen(catalog.status === 'ready' || catalog.status === 'loading'),
    onClick: () => { if (catalog.status === 'ready') setOpen(true) },
    onBlur: (event: FocusEvent<Editor>) => {
      onCommit(event.currentTarget.value)
      closeList()
    },
    onKeyDown: handleKeyDown,
  }
  const padding = hasPicker && multiple ? 'pr-16' : hasPicker || multiple ? 'pr-9' : 'pr-3'
  const inputClass = `block w-full rounded-xl border border-transparent bg-black/[0.04] py-2.5 pl-3 text-sm text-gray-700 outline-none transition-[border-color] focus:border-blue-300 dark:bg-white/[0.06] dark:text-gray-200 dark:focus:border-blue-500/50 ${padding}`
  const iconClass = 'flex items-center justify-center rounded-md p-1 text-gray-400 hover:bg-black/[0.05] focus-visible:ring-2 focus-visible:ring-blue-400 disabled:opacity-40 dark:hover:bg-white/[0.08]'

  return (
    <div>
      <div className="mb-1.5 flex flex-wrap items-center gap-x-2 gap-y-1">
        <label htmlFor={id} className="text-sm text-gray-600 dark:text-gray-300">{label}</label>
        {hasPicker && (
          <button type="button" aria-controls={id} disabled={!canLoad || catalog.status === 'loading'}
            onClick={() => openPicker(true)}
            className="rounded-lg bg-blue-100 px-2 py-1 text-xs font-medium text-blue-700 transition-colors enabled:hover:bg-blue-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500 disabled:opacity-50 dark:bg-blue-500/20 dark:text-blue-300 dark:enabled:hover:bg-blue-500/30 dark:focus-visible:outline-blue-400">
            {catalog.status === 'loading' ? tr('读取中…') : catalog.status === 'ready' ? tr('刷新模型') : tr('读取模型')}
          </button>
        )}
      </div>
      <div ref={anchor} className="relative">
        {expanded
          ? <textarea {...inputProps} rows={5} className={`${inputClass} min-h-[80px] max-h-[60vh] resize-y custom-scrollbar`} />
          : <input {...inputProps} type="text" className={inputClass} />}
        <div className="absolute right-2 top-2 flex items-center gap-1">
          {multiple && (
            <TooltipButton tooltip={expanded ? tr('恢复输入框') : tr('展开输入框')} className={iconClass}
              onClick={() => { closeList(); setExpanded(!expanded) }}>
              {expanded ? <CollapseIcon className="h-4 w-4" /> : <ExpandIcon className="h-4 w-4" />}
            </TooltipButton>
          )}
          {hasPicker && (
            <button type="button" aria-label={tr('选择服务商模型')} aria-haspopup="listbox" aria-expanded={showList}
              disabled={!canLoad || catalog.status === 'loading'} className={iconClass}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => showList ? closeList() : openPicker(false)}>
              <ChevronDownIcon className={`h-4 w-4 transition-transform ${showList ? 'rotate-180' : ''}`} />
            </button>
          )}
        </div>
        {showList && (
          <div style={{ maxHeight: menuMaxHeight }} className={`absolute inset-x-0 z-50 ${DROPDOWN_PANEL_CLASS} ${placement === 'top' ? 'bottom-full mb-1.5 animate-dropdown-up' : 'top-full mt-1.5 animate-dropdown-down'}`}>
            <div id={listId} role="listbox" aria-label={label} className={DROPDOWN_SCROLL_CLASS}>
              {matches.map((model, index) => (
                <button key={model} id={`${listId}-${index}`} type="button" role="option" tabIndex={-1}
                  aria-selected={selectedModel === model}
                  onMouseDown={(event) => event.preventDefault()} onClick={() => choose(model)}
                  className={`block min-h-9 w-full break-all px-3 py-2 text-left text-xs transition-colors ${activeIndex === index ? 'ring-2 ring-inset ring-blue-400' : ''} ${selectedModel === model ? 'bg-black/[0.05] font-medium text-blue-600 dark:bg-white/[0.08] dark:text-blue-400' : 'text-gray-700 hover:bg-gray-50 dark:text-gray-300 dark:hover:bg-white/[0.06]'}`}>
                  {model}
                </button>
              ))}
              {!matches.length && <div role="status" className="px-3 py-2 text-xs text-gray-500">{tr('没有匹配的模型')}</div>}
            </div>
          </div>
        )}
      </div>
      {catalog.status === 'error' && <p role="status" className="mt-1.5 text-xs text-amber-700 dark:text-amber-400">{uiMessage(catalog.message)}</p>}
    </div>
  )
}
