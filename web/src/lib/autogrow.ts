// textarea attachment: height follows the text, on typing and on width changes
export function autogrow(el: HTMLTextAreaElement): () => void {
  const fit = () => {
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight}px`
  }
  fit()
  el.addEventListener('input', fit)
  // only re-fit on width changes, so our own height writes don't loop
  let width = el.clientWidth
  const ro = new ResizeObserver(() => {
    if (el.clientWidth === width) return
    width = el.clientWidth
    fit()
  })
  ro.observe(el)
  return () => {
    el.removeEventListener('input', fit)
    ro.disconnect()
  }
}
