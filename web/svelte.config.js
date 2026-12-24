/** @type {import("@sveltejs/vite-plugin-svelte").SvelteConfig} */
export default {
  compilerOptions: {
    cssHash: ({ hash, css, name }) => `svelte-${name}-${hash(css)}`,
  },
}
