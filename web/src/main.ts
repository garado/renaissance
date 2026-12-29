import { mount } from 'svelte'
import './app.css'
import App from './App.svelte'
import { applyAccent } from './lib/accent.svelte'

applyAccent()

const app = mount(App, {
  target: document.getElementById('app')!,
})

export default app
