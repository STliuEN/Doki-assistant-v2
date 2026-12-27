import { authFetch } from './client'
import { endpoints } from './endpoints'
import type { components } from '../types/openapi.generated'

type TranslationRequest = components['schemas']['DialogueTranslateRequest']
export type DialogueTranslatePayload = Omit<TranslationRequest, 'event'>

export interface DialogueTranslateCallbacks {
  onChunk: (content: string) => void
  onDone?: () => void
  onError?: (error: string) => void
}

export const translateApi = {
  streamDialogue: async (
    payload: DialogueTranslatePayload,
    callbacks: DialogueTranslateCallbacks,
    signal?: AbortSignal
  ): Promise<void> => {
    const response = await authFetch(endpoints.dialogueTranslateStream, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...payload, event: 'translation.requested' } satisfies TranslationRequest),
      signal,
    })

    if (!response.ok || !response.body) {
      throw new Error(`HTTP ${response.status}`)
    }

    const reader = response.body.getReader()
    const decoder = new TextDecoder()
    let buffer = ''

    try {
      while (true) {
        const { done, value } = await reader.read()
        if (done) break

        buffer += decoder.decode(value, { stream: true })
        const lines = buffer.split('\n')
        buffer = lines.pop() || ''

        for (const line of lines) {
          if (!line.startsWith('data: ')) continue
          let data: { type?: string; content?: string; event?: string }
          try {
            data = JSON.parse(line.slice(6))
          } catch {
            throw new Error('翻译数据格式错误')
          }
          if (data.type === 'done') {
            if (data.event !== 'translation.completed') throw new Error('翻译结束事件无效')
            callbacks.onDone?.()
            return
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

      throw new Error('翻译连接中断，结果不完整')
    } finally {
      await reader.cancel().catch(() => {})
      reader.releaseLock()
    }
  },
}
