import { tick } from 'svelte'

/**
 * Endless list of equal-height rows, keyed by an integer index, inside a scroller.
 * Rows are marked with `data-row`; anything above the first row (a sticky head) is allowed.
 */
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

  /** scrollTop that puts row i at the top, under the head */
  offset(el: HTMLElement, i: number): number {
    return (i - this.first) * this.#height(el)
  }

  /** index of the row y px below the top of the view (head included) */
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

  /** add rows when the scroll nears either end, keeping the view still when adding above */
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

/** runs fn at most once per animation frame */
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
