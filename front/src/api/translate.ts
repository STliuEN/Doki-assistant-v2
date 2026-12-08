import { authFetch } from './client'
import { endpoints } from './endpoints'

export interface DialogueTranslatePayload {
  language_a: string
  language_b: string
  text: string
  model_config_id?: string
  custom_instruction?: string
  fast_mode?: boolean
}

export interface DialogueTranslateCallbacks {
  onChunk: (content: string) => void
  onDone?: () => void
  onError?: (error: string) => void
}

export const translateApi = {
  dialogueStream: endpoints.dialogueTranslateStream,

  streamDialogue: async (
    payload: DialogueTranslatePayload,
    callbacks: DialogueTranslateCallbacks,
    signal?: AbortSignal
  ): Promise<void> => {
    const response = await authFetch(endpoints.dialogueTranslateStream, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal,
    })

    if (!response.ok || !response.body) {
      throw new Error(`HTTP ${response.status}`)
    }

    const reader = response.body.getReader()
    const decoder = new TextDecoder()
    let buffer = ''

    while (true) {
      const { done, value } = await reader.read()
      if (done) break

      buffer += decoder.decode(value, { stream: true })
      const lines = buffer.split('\n')
      buffer = lines.pop() || ''

      for (const line of lines) {
        if (!line.startsWith('data: ')) continue
        let data: { type?: string; content?: string }
        try {
          data = JSON.parse(line.slice(6)) as { type?: string; content?: string }
        } catch {
          continue
        }
        if (data.type === 'response' && data.content) {
          callbacks.onChunk(data.content)
        }
        if (data.type === 'error') {
          const message = data.content || '翻译失败'
          callbacks.onError?.(message)
          throw new Error(message)
        }
      }
    }

    callbacks.onDone?.()
  },
}
