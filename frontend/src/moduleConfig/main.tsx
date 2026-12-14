import '@fontsource/noto-sans/400.css'
import '@fontsource/noto-sans/500.css'
import '@fontsource/noto-sans/600.css'

import { theme } from '@coworkers/cw-utils'
import { Alert, CssBaseline, GlobalStyles, ThemeProvider } from '@mui/material'
import { type ComponentType, StrictMode } from 'react'
import { createRoot } from 'react-dom/client'

import { GreetingPickerConfig } from './GreetingPickerConfig'
import { type ModuleConfigInit, onInit } from './hostBridge'

// One page serves every module with `config_ui = True`: the builder says in
// `init.moduleName` which module the flow designer opened.
const CONFIG_WINDOWS: Record<string, ComponentType<{ init: ModuleConfigInit }>> = {
  greeting_picker: GreetingPickerConfig,
}

const element = document.getElementById('root')

if (element) {
  const root = createRoot(element)
  onInit((init) => {
    const ConfigWindow = CONFIG_WINDOWS[init.moduleName]
    root.render(
      <StrictMode>
        <ThemeProvider theme={theme}>
          <CssBaseline />
          <GlobalStyles styles={{ 'html, body': { background: 'transparent', overflow: 'hidden' } }} />
          {ConfigWindow ? (
            <ConfigWindow init={init} />
          ) : (
            <Alert severity="error">This addon has no configuration window for {init.moduleName}.</Alert>
          )}
        </ThemeProvider>
      </StrictMode>,
    )
  })
}
