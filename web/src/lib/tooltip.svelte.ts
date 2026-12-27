import type { Attachment } from 'svelte/attachments'

const DELAY_MS = 150

class TooltipState {
  text = $state('')
  anchor = $state<DOMRect | null>(null)
  #owner: HTMLElement | null = null

  open(owner: HTMLElement, text: string): void {
    this.#owner = owner
    this.text = text
    this.anchor = owner.getBoundingClientRect()
  }

  close(owner: HTMLElement): void {
    if (owner !== this.#owner) return
    this.#owner = null
    this.anchor = null
  }
}

export const tooltip = new TooltipState()

export function tip(text: string | undefined): Attachment<HTMLElement> {
  return (node) => {
    let timer: ReturnType<typeof setTimeout> | undefined

    const show = () => {
      clearTimeout(timer)
      timer = setTimeout(() => {
        if (text) tooltip.open(node, text)
      }, DELAY_MS)
    }
    const hide = () => {
      clearTimeout(timer)
      tooltip.close(node)
    }

    node.addEventListener('mouseenter', show)
    node.addEventListener('mouseleave', hide)
    node.addEventListener('focusin', show)
    node.addEventListener('focusout', hide)
    node.addEventListener('pointerdown', hide)

    return () => {
      hide()
      node.removeEventListener('mouseenter', show)
      node.removeEventListener('mouseleave', hide)
      node.removeEventListener('focusin', show)
      node.removeEventListener('focusout', hide)
      node.removeEventListener('pointerdown', hide)
    }
  }
}
