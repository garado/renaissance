import { glide } from './scroll-anim'

// where the last press is still sliding to, so quick presses keep stepping
let heading: { board: HTMLElement; left: number; until: number } | null = null

export function stepBoard(dir: 1 | -1): boolean {
  const board = document.querySelector<HTMLElement>('[data-board]')
  if (!board) return false
  const left = board.getBoundingClientRect().left
  const track = board.querySelector<HTMLElement>(':scope > [data-board-track]') ?? board
  const starts = [...track.children].map((c) => c.getBoundingClientRect().left - left + board.scrollLeft)
  const max = board.scrollWidth - board.clientWidth
  const at = heading && heading.board === board && performance.now() < heading.until ? heading.left : board.scrollLeft
  const found = dir === 1 ? starts.find((x) => x > at + 1) : starts.findLast((x) => x < at - 1)
  const target = Math.max(0, Math.min(max, found ?? (dir === 1 ? max : 0)))
  heading = { board, left: target, until: performance.now() + 300 }
  glide(board, { left: target })
  return true
}
