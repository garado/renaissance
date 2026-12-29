import { mount } from 'svelte'
import './app.css'
import App from './App.svelte'
import { applyAccent } from './lib/accent.svelte'

applyAccent()

const app = mount(App, {
  target: document.getElementById('app')!,
})

export default app

// shift + hover reveals sensitive text
const shift = (on: boolean) => {
  if (on) document.documentElement.dataset.shift = ''
  else delete document.documentElement.dataset.shift
}
window.addEventListener('keydown', (e) => shift(e.shiftKey))
window.addEventListener('keyup', (e) => shift(e.shiftKey))
window.addEventListener('blur', () => shift(false))
