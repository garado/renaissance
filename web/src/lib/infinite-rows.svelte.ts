import { tick } from 'svelte'

export class InfiniteRows {
  first = $state(0)
  count = $state(0)
  readonly #chunk: number

  constructor(center: number, chunk: number) {
    this.#chunk = chunk
    this.first = center - chunk
    this.count = chunk * 3
  }

  get indexes(): number[] {
    return Array.from({ length: this.count }, (_, i) => this.first + i)
  }

  #height(el: HTMLElement): number {
    return el.querySelector<HTMLElement>('[data-row]')?.offsetHeight ?? 0
  }

  offset(el: HTMLElement, i: number): number {
    return (i - this.first) * this.#height(el)
  }

  rowAt(el: HTMLElement, y: number): number {
    const h = this.#height(el)
    const head = el.querySelector<HTMLElement>('[data-row]')?.offsetTop ?? 0
    if (!h) return this.first
    const i = this.first + Math.floor((el.scrollTop + y - head) / h)
    return Math.max(this.first, Math.min(this.first + this.count - 1, i))
  }

  visible(el: HTMLElement, i: number): boolean {
    const h = this.#height(el)
    const top = this.offset(el, i)
    return top + h > el.scrollTop && top < el.scrollTop + el.clientHeight - (el.querySelector<HTMLElement>('[data-row]')?.offsetTop ?? 0)
  }

  async extend(el: HTMLElement, edge = 500): Promise<void> {
    if (el.scrollTop < edge) {
      const fromEnd = el.scrollHeight - el.scrollTop
      this.first -= this.#chunk
      this.count += this.#chunk
      await tick()
      el.scrollTop = el.scrollHeight - fromEnd
    } else if (el.scrollTop + el.clientHeight > el.scrollHeight - edge) {
      this.count += this.#chunk
    }
  }
}

export function perFrame(fn: () => void): () => void {
  let frame = 0
  return () => {
    if (frame) return
    frame = requestAnimationFrame(() => {
      frame = 0
      fn()
    })
  }
}
