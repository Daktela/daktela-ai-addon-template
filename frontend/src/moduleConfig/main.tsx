import '@fontsource/noto-sans/400.css'
import '@fontsource/noto-sans/500.css'
import '@fontsource/noto-sans/600.css'

import { theme } from '@coworkers/cw-utils'
import { CssBaseline, GlobalStyles, ThemeProvider } from '@mui/material'
import { type ComponentType, StrictMode } from 'react'
import { createRoot } from 'react-dom/client'

import { GreetingPickerConfig } from './GreetingPickerConfig'
import { type ModuleConfigInit, onInit } from './hostBridge'

// One page serves every module with `config_ui = True`: the builder says in
// `init.moduleName` which module the flow designer opened.
const CONFIG_WINDOWS: Record<string, ComponentType<{ init: ModuleConfigInit }>> = {
  greeting_picker: GreetingPickerConfig,
}

const root = createRoot(document.getElementById('root') as HTMLElement)

onInit((init) => {
  const ConfigWindow = CONFIG_WINDOWS[init.moduleName]
  root.render(
    <StrictMode>
      <ThemeProvider theme={theme}>
        <CssBaseline />
        <GlobalStyles styles={{ 'html, body': { background: 'transparent', overflow: 'hidden' } }} />
        {ConfigWindow && <ConfigWindow init={init} />}
      </ThemeProvider>
    </StrictMode>,
  )
})
