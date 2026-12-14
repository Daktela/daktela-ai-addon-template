import { Alert, Chip, Stack, TextField } from '@mui/material'
import { useEffect, useRef, useState } from 'react'
import { z } from 'zod'

import { type ModuleConfigInit, requestAddon, saveAttributes } from './hostBridge'

const suggestionsSchema = z.array(z.object({ text: z.string() }))

type Suggestion = z.infer<typeof suggestionsSchema>[number]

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
  const [loadFailed, setLoadFailed] = useState(false)
  const [saveFailed, setSaveFailed] = useState(false)
  // A blur and a chip click can come one after the other. Send the saves in
  // order, so the builder stores the last value and not the one that arrived last.
  const saves = useRef<Promise<void>>(Promise.resolve())

  // Data from the addon: the window asks the builder, the builder asks the addon.
  useEffect(() => {
    requestAddon(`/api/module-config/greeting_picker/suggestions/${lang}`, suggestionsSchema)
      .then(setSuggestions)
      .catch(() => setLoadFailed(true))
  }, [lang])

  const save = (value: string) => {
    setGreeting(value)
    saves.current = saves.current.then(async () => {
      const result = await saveAttributes({ greeting: value }).catch(() => ({ ok: false }))
      setSaveFailed(!result.ok)
    })
    return saves.current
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
      {loadFailed && <Alert severity="error">{text.loadFailed}</Alert>}
      {saveFailed && <Alert severity="error">{text.saveFailed}</Alert>}
    </Stack>
  )
}
