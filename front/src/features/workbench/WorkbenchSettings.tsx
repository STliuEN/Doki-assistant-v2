import { useEffect, useState } from 'react'
import { ArrowDown, ArrowUp, Check, SlidersHorizontal } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { modelConfigApi } from '../../api/modelConfig'
import type { ModuleId, WorkbenchConfig } from '../../api/workbench'
import type { ModelConfig } from '../../types/api'
import { enabled, useWorkbench, visible } from './context'

const field = 'w-full mt-1 px-3 py-2 rounded-md border border-[var(--color-border)] bg-[var(--color-bg)] text-sm'
const moveButton = 'rounded p-1.5 hover:bg-[var(--color-bg-secondary)] disabled:opacity-25'
const switches = ['note_tools', 'retrieval_tool', 'mcp_tools', 'doki_rag_mcp'] as const

export default function WorkbenchSettings() {
  const { t } = useTranslation()
  const { config, local_connector_available, save } = useWorkbench()
  const [edit, setEdit] = useState<{ base: string; draft: WorkbenchConfig } | null>(null)
  const draft = edit?.draft ?? config
  const snapshot = JSON.stringify(config)
  const conflict = edit !== null && edit.base !== snapshot
  const [models, setModels] = useState<ModelConfig[]>([])
  const [modelError, setModelError] = useState(false)
  const [state, setState] = useState<'idle' | 'saving' | 'saved' | 'failed'>('idle')
  const pages = visible(draft)
  const label = (id: ModuleId) => t(id === 'knowledge' ? 'workbench.knowledge' : 'nav.' + id)

  useEffect(() => {
    modelConfigApi.list().then(result => {
      setModels((result.data ?? []).filter(item => item.is_active))
    }).catch(() => setModelError(true))
  }, [])

  function update(patch: Partial<WorkbenchConfig>) {
    const next = { ...draft, ...patch }
    const choices = visible(next)
    if (choices.length && !choices.includes(next.home)) next.home = choices[0]
    setEdit(JSON.stringify(next) === snapshot ? null : { base: edit?.base ?? snapshot, draft: next })
    setState('idle')
  }

  function move(index: number, delta: number) {
    const order = [...draft.order]
    const [item] = order.splice(index, 1)
    order.splice(index + delta, 0, item)
    update({ order })
  }

  function toggle(key: 'hidden' | 'disabled', id: ModuleId) {
    const ids = draft[key]
    update({ [key]: ids.includes(id) ? ids.filter(value => value !== id) : [...ids, id] })
  }

  async function submit() {
    if (!pages.length || conflict) return
    setState('saving')
    try {
      await save(draft)
      setEdit(null)
      setState('saved')
    } catch {
      setState('failed')
    }
  }

  const dirty = edit !== null
  return (
    <section className="rounded-lg border border-[var(--color-border)] bg-[var(--color-card)] p-5 text-sm text-[var(--color-text)]">
      <h2 className="mb-5 flex items-center gap-2 text-base font-semibold">
        <SlidersHorizontal size={17} />{t('workbench.title')}
      </h2>
      <fieldset className="min-w-0 space-y-5" disabled={state === 'saving'}>
        <div className="grid gap-4 sm:grid-cols-2">
          <label>{t('workbench.home')}
            <select className={field} value={draft.home} onChange={event => update({ home: event.target.value as ModuleId })}>
              {pages.map(id => <option key={id} value={id}>{label(id)}</option>)}
            </select>
          </label>
          <label>{t('workbench.model')}
            <select className={field} value={draft.default_model_id ?? ''} onChange={event => update({ default_model_id: event.target.value || null })}>
              <option value="">{t('workbench.system')}</option>
              {draft.default_model_id && !models.some(model => model.id === draft.default_model_id) &&
                <option disabled value={draft.default_model_id}>{t('workbench.inactive')}</option>}
              {models.map(model => <option key={model.id} value={model.id}>{model.provider} / {model.model_name}</option>)}
            </select>
          </label>
        </div>
        {modelError && <p role="alert">{t('workbench.modelError')}</p>}
        <div>
          <h3 className="font-medium">{t('workbench.navigation')}</h3>
          <p className="mt-1 mb-3 text-xs leading-5 text-[var(--color-text-secondary)]">{t('workbench.hint')}</p>
          <div className="divide-y divide-[var(--color-border)]">
            {draft.order.map((id, index) => {
              const linked = id === 'sessions' && !enabled(draft, 'chat')
              return (
                <div key={id} className="module-row flex items-center gap-3 py-2">
                  <div className="flex-1">
                    {label(id)}
                    {linked && <p className="text-xs text-[var(--color-text-secondary)]">{t('workbench.chatRequired')}</p>}
                  </div>
                  <label className="flex items-center gap-1">
                    <input type="checkbox" aria-label={label(id) + ' ' + t('workbench.enabled')} disabled={linked}
                      checked={enabled(draft, id)} onChange={() => toggle('disabled', id)} />
                    {t('workbench.enabled')}
                  </label>
                  <label className="flex items-center gap-1">
                    <input type="checkbox" aria-label={label(id) + ' ' + t('workbench.show')} disabled={!enabled(draft, id)}
                      checked={!draft.hidden.includes(id)} onChange={() => toggle('hidden', id)} />
                    {t('workbench.show')}
                  </label>
                  <div className="flex">
                    <button type="button" className={moveButton} aria-label={t('workbench.up') + ' ' + label(id)}
                      disabled={index === 0} onClick={() => move(index, -1)}><ArrowUp size={15} /></button>
                    <button type="button" className={moveButton} aria-label={t('workbench.down') + ' ' + label(id)}
                      disabled={index === draft.order.length - 1} onClick={() => move(index, 1)}><ArrowDown size={15} /></button>
                  </div>
                </div>
              )
            })}
          </div>
          {(!enabled(draft, 'knowledge') || !enabled(draft, 'notes') ||
            !enabled(config, 'knowledge') || !enabled(config, 'notes')) && (
            <p className="mt-2 text-xs leading-5 text-[var(--color-text-secondary)]">{t('workbench.indexHint')}</p>
          )}
          {!pages.length && <p role="alert" className="text-[var(--color-danger)]">{t('workbench.empty')}</p>}
        </div>
        <label className="block">{t('workbench.prompt')}
          <textarea className={field} rows={2} maxLength={2000} placeholder={t('workbench.promptHint')}
            value={draft.workspace_prompt} onChange={event => update({ workspace_prompt: event.target.value })} />
        </label>
        <label className="block">{t('workbench.glossary')}
          <textarea className={field} rows={3} maxLength={4000} placeholder={t('workbench.example')}
            value={draft.translation_glossary} onChange={event => update({ translation_glossary: event.target.value })} />
        </label>
        <div className="space-y-3">
          <h3 className="font-medium">{t('workbench.access')}</h3>
          <p className="text-xs text-[var(--color-text-secondary)]">{t('workbench.toolHint')}</p>
          <div className="grid gap-3 sm:grid-cols-2">
            {switches.map(key => (
              <label key={key} className="flex items-center gap-2">
                <input type="checkbox" checked={draft[key]} onChange={event => update({ [key]: event.target.checked })} />
                {t('workbench.' + key)}
              </label>
            ))}
          </div>
          <p className="text-xs text-[var(--color-text-secondary)]">
            {t(local_connector_available ? 'workbench.connectorHint' : 'workbench.connectorOff')}
          </p>
          <label className="block">{t('workbench.risk')}
            <select value={draft.confirmation} className={field} onChange={event => update({ confirmation: event.target.value as WorkbenchConfig['confirmation'] })}>
              <option value="confirm">{t('workbench.confirm')}</option>
              <option value="block">{t('workbench.block')}</option>
            </select>
          </label>
        </div>
        <div data-dirty={dirty} className="preferences-actions flex flex-wrap items-center justify-end gap-3 border-t border-[var(--color-border)] pt-4">
          {state === 'saved' && <span role="status" className="mr-auto flex items-center gap-1"><Check size={15} />{t('workbench.saved')}</span>}
          {conflict && state !== 'saving' && <span role="alert" className="mr-auto text-[var(--color-danger)]">{t('workbench.conflict')}</span>}
          {!conflict && state === 'failed' && <span role="alert" className="mr-auto text-[var(--color-danger)]">{t('workbench.failed')}</span>}
          <button type="button" disabled={!dirty} onClick={() => { setEdit(null); setState('idle') }}
            className="disabled:opacity-40">{t('workbench.reset')}</button>
          <button type="button" disabled={!pages.length || !dirty || conflict} onClick={submit}
            className="rounded-md bg-[var(--color-accent)] px-4 py-2 font-medium text-white disabled:opacity-45">
            {t(state === 'saving' ? 'workbench.saving' : 'workbench.save')}
          </button>
        </div>
      </fieldset>
    </section>
  )
}
