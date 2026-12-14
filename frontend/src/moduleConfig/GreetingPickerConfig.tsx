import { Alert, Chip, Stack, TextField } from '@mui/material'
import { useEffect, useState } from 'react'

import { type ModuleConfigInit, requestAddon, saveAttributes } from './hostBridge'

type Suggestion = { text: string }

const TEXTS = {
  en: {
    greeting: 'Greeting',
    loadFailed: 'The suggestions could not be loaded.',
    saveFailed: 'The greeting could not be saved.',
  },
  cs: {
    greeting: 'Pozdrav',
    loadFailed: 'Návrhy se nepodařilo načíst.',
    saveFailed: 'Pozdrav se nepodařilo uložit.',
  },
}

export function GreetingPickerConfig({ init }: { init: ModuleConfigInit }) {
  const lang = init.locale.toLowerCase().startsWith('cs') ? 'cs' : 'en'
  const text = TEXTS[lang]
  const [greeting, setGreeting] = useState(String(init.attributes.greeting ?? ''))
  const [suggestions, setSuggestions] = useState<Suggestion[]>([])
  const [error, setError] = useState('')

  // Data from the addon: the window asks the builder, the builder asks the addon.
  useEffect(() => {
    requestAddon<Suggestion[]>(`/api/module-config/greeting_picker/suggestions/${lang}`)
      .then((response) => {
        if (response.status !== 200) throw new Error(`status ${response.status}`)
        setSuggestions(response.data)
      })
      .catch(() => setError(text.loadFailed))
  }, [lang, text.loadFailed])

  const save = async (value: string) => {
    setGreeting(value)
    const result = await saveAttributes({ greeting: value }).catch(() => ({ ok: false }))
    setError(result.ok ? '' : text.saveFailed)
  }

  return (
    <Stack gap={1.5} sx={{ py: 1 }}>
      <TextField
        label={text.greeting}
        size="small"
        multiline
        value={greeting}
        disabled={init.readOnly}
        onChange={(event) => setGreeting(event.target.value)}
        onBlur={() => void save(greeting)}
      />
      <Stack direction="row" gap={1} flexWrap="wrap">
        {suggestions.map((suggestion) => (
          <Chip
            key={suggestion.text}
            label={suggestion.text}
            variant={suggestion.text === greeting ? 'filled' : 'outlined'}
            color={suggestion.text === greeting ? 'primary' : 'default'}
            disabled={init.readOnly}
            onClick={() => void save(suggestion.text)}
          />
        ))}
      </Stack>
      {error && <Alert severity="error">{error}</Alert>}
    </Stack>
  )
}
