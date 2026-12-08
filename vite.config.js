import { defineConfig } from 'vite'

export default defineConfig(({ command }) => ({
  assetsInclude: ['**/*.glb', '**/*.fbx'],
  base: command === 'build' ? '/castle3d/' : '/',
  server: {
    host: '127.0.0.1',
    port: 5181,
    strictPort: true
  }
}))
