import type { Attachment } from 'svelte/attachments'

// sizes the element to reach the bottom of the window, less the page's bottom padding
export function fillHeight(): Attachment<HTMLElement> {
  return (el) => {
    const set = () => {
      const root = getComputedStyle(document.documentElement)
      const rem = parseFloat(root.fontSize) || 16
      const pad = (parseFloat(root.getPropertyValue('--page-pad-y')) || 0) * rem
      const top = el.getBoundingClientRect().top + window.scrollY
      el.style.height = `${Math.max(240, window.innerHeight - top - pad)}px`
    }
    set()
    const observer = new ResizeObserver(set)
    observer.observe(document.body)
    window.addEventListener('resize', set)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', set)
      el.style.height = ''
    }
  }
}
