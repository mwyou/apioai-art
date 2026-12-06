import { useId } from 'react'
import { t as tr } from '../lib/i18n'

export default function WorkspaceSwitch({ agent, onChange, label }: {
  agent: boolean
  onChange: (agent: boolean) => void
  label: string
}) {
  const name = useId()
  return (
    <div role="radiogroup" aria-label={label} data-agent={agent} data-tauri-drag-region="false" className="workspace-switch">
      <span className="workspace-switch-thumb" aria-hidden="true" />
      {[tr('画廊'), 'Agent'].map((text, i) => (
        <label key={i} className="relative flex min-w-0 items-stretch">
          <input type="radio" name={name} checked={agent === (i === 1)} onChange={() => onChange(i === 1)}
            className="peer absolute inset-0 h-full w-full cursor-pointer opacity-0" />
          <span className="pointer-events-none flex w-full items-center justify-center rounded-full text-[13px] leading-none text-neutral-600 peer-checked:font-medium peer-checked:text-neutral-950 peer-focus-visible:ring-2 peer-focus-visible:ring-blue-500 dark:text-neutral-400 dark:peer-checked:text-white">
            {text}
          </span>
        </label>
      ))}
    </div>
  )
}
