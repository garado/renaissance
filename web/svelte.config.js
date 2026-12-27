export default {
  compilerOptions: {
    cssHash: ({ hash, css, name }) => `svelte-${name}-${hash(css)}`,
  },
}
