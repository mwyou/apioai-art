import { useLayoutEffect, useState, type RefObject } from 'react'
import { DEFAULT_DROPDOWN_MAX_HEIGHT, getDropdownSpace } from '../lib/dropdown'

export function useDropdownLayout(anchor: RefObject<HTMLElement | null>, open: boolean, activeId?: string) {
  const [menuMaxHeight, setMenuMaxHeight] = useState(DEFAULT_DROPDOWN_MAX_HEIGHT)
  const [placement, setPlacement] = useState<'top' | 'bottom'>('bottom')

  useLayoutEffect(() => {
    if (!open) return
    const update = () => {
      if (!anchor.current) return
      const { above, below } = getDropdownSpace(anchor.current)
      const openUp = below < 120 && above > below
      setPlacement(openUp ? 'top' : 'bottom')
      setMenuMaxHeight(Math.max(0, Math.min(DEFAULT_DROPDOWN_MAX_HEIGHT, Math.floor(openUp ? above : below))))
    }
    update()
    window.addEventListener('resize', update)
    window.addEventListener('scroll', update, true)
    return () => {
      window.removeEventListener('resize', update)
      window.removeEventListener('scroll', update, true)
    }
  }, [anchor, open])

  useLayoutEffect(() => {
    const row = open && activeId ? document.getElementById(activeId) : null
    const list = row?.parentElement
    if (!row || !list) return
    const bounds = list.getBoundingClientRect()
    const item = row.getBoundingClientRect()
    if (item.top < bounds.top) list.scrollTop += item.top - bounds.top
    else if (item.bottom > bounds.bottom) list.scrollTop += item.bottom - bounds.bottom
  }, [open, activeId, menuMaxHeight])

  return { placement, menuMaxHeight }
}
