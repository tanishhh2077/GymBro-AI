import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import tseslint from 'typescript-eslint'
import { defineConfig, globalIgnores } from 'eslint/config'

export default defineConfig([
  globalIgnores([
    'dist', 'dist-site', '.superpowers/**', 'build/**', 'ml/.venv/**',
    'ios/App/App/public/**', 'ios/**/DerivedData/**',
    'android/**/build/**', 'android/app/src/main/assets/public/**',
    // Vega is a separate app with its own linter (vega/src/frontend, oxlint).
    'vega/**',
  ]),
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      js.configs.recommended,
      tseslint.configs.recommended,
      reactHooks.configs.flat.recommended,
      reactRefresh.configs.vite,
    ],
    languageOptions: {
      globals: globals.browser,
    },
  },
])
