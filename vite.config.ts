import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import fs from 'node:fs'
import path from 'node:path'

const buildVersion = String(Date.now())

function versionJsonPlugin(): Plugin {
  return {
    name: 'version-json-plugin',
    writeBundle(options) {
      const outDir = options.dir || 'dist'
      fs.writeFileSync(
        path.resolve(outDir, 'version.json'),
        JSON.stringify({ version: buildVersion })
      )
    }
  }
}

export default defineConfig({
  define: {
    __APP_VERSION__: JSON.stringify(buildVersion)
  },
  plugins: [react(), tailwindcss(), versionJsonPlugin()]
})
