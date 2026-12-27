import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { KeyRound, LockKeyhole, Pencil, UserRound, X } from 'lucide-react'
import * as Dialog from '@radix-ui/react-dialog'
import { authApi, authErrorMessage } from '../api/auth'
import { PasswordField, PhoneField } from '../layouts/AuthLayout'
import { useUserStore } from '../stores/useUserStore'
import type { UserInfo } from '../types/api'

function ownerOf(user: UserInfo | null) {
  return user?.id || user?.user_id || user?.uuid
}

function sameAccount(owner: string | undefined) {
  const { token, userInfo } = useUserStore.getState()
  return Boolean(token && owner && owner === ownerOf(userInfo))
}

function PasswordDialog({ owner, onSuccess }: { owner?: string, onSuccess: () => void }) {
  const { t, i18n } = useTranslation()
  const en = i18n.resolvedLanguage === 'en-US'
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function changePassword(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy || !sameAccount(owner)) return
    const data = new FormData(event.currentTarget)
    const oldPassword = String(data.get('old_password') ?? '')
    const password = String(data.get('new_password') ?? '')
    if (Array.from(password).length < 8) return setError(en ? 'Use at least 8 characters.' : '新密码至少需要 8 个字符。')
    if (password === oldPassword) return setError(t('profile.samePassword'))
    if (password !== data.get('confirm_password')) return setError(t('profile.passwordMismatch'))
    setBusy(true)
    setError('')
    try {
      const result = await authApi.updatePassword(oldPassword, password)
      if (!sameAccount(owner)) return
      if (result.token) useUserStore.getState().setToken(result.token)
      setOpen(false)
      onSuccess()
    } catch (err) {
      setError(authErrorMessage(err, t('profile.passwordError')))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog.Root open={open} onOpenChange={(next) => {
      if (!busy) { setOpen(next); setError('') }
    }}>
      <Dialog.Trigger className="quiet-action"><KeyRound size={16} />{t('profile.changePassword')}</Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/40" />
        <Dialog.Content className="account-dialog panel">
          <div className="flex items-center justify-between">
            <Dialog.Title className="font-heading text-lg">{t('profile.changePassword')}</Dialog.Title>
            <Dialog.Close className="icon-action" disabled={busy} aria-label={t('profile.cancel')}><X size={17} /></Dialog.Close>
          </div>
          <Dialog.Description className="account-hint">
            {en ? 'Use at least 8 characters. Other sessions will be signed out.' : '新密码至少需要 8 个字符。修改后，其他会话将退出登录。'}
          </Dialog.Description>
          <form onSubmit={changePassword} aria-busy={busy}>
            <fieldset className="account-fields" disabled={busy}>
              <PasswordField name="old_password" label={t('profile.oldPassword')} current />
              <PasswordField name="new_password" label={t('profile.newPassword')} />
              <PasswordField name="confirm_password" label={t('profile.confirmPassword')} />
              {error && <p role="alert" className="account-error">{error}</p>}
              <button className="primary-action" type="submit">{busy ? t('common.loading') : t('profile.changePassword')}</button>
            </fieldset>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

export default function Profile() {
  const { t, i18n } = useTranslation()
  const en = i18n.resolvedLanguage === 'en-US'
  const user = useUserStore((s) => s.userInfo)
  const owner = ownerOf(user)
  const [ready, setReady] = useState(false)
  const [retry, setRetry] = useState(0)
  const [editing, setEditing] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  useEffect(() => {
    if (!sameAccount(owner)) return
    let active = true
    authApi.getProfile().then((profile) => {
      if (!active || !sameAccount(owner)) return
      if (ownerOf(profile) !== owner) throw new Error()
      useUserStore.getState().setUserInfo(profile)
      setReady(true)
    }).catch((err) => {
      if (active && sameAccount(owner)) {
        setError(authErrorMessage(err, en ? 'Could not load your profile.' : '无法加载最新资料。'))
      }
    })
    return () => { active = false }
  }, [owner, retry, en])

  if (!user) return null
  const fields = {
    username: user.username,
    telephone: user.phone ?? '',
    gender: user.gender ?? '',
    bio: user.bio ?? '',
  }
  const empty = en ? 'Not set' : '未填写'
  const gender = fields.gender === '1' ? t('profile.male') : fields.gender === '2' ? t('profile.female') : fields.gender
  const rows = [
    [t('profile.username'), fields.username],
    [t('profile.email'), user.email],
    [t('profile.phone'), fields.telephone],
    [t('profile.gender'), gender],
    [t('profile.bio'), fields.bio],
  ]

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy || !sameAccount(owner)) return
    const data = new FormData(event.currentTarget)
    const changes: Record<string, string | null> = {}
    for (const [key, previous] of Object.entries(fields)) {
      const raw = String(data.get(key) ?? '')
      if (raw === previous) continue
      const value = raw.trim()
      if (key === 'username' && !value) return setError(en ? 'Enter a username.' : '请填写用户名。')
      // The API leaves omitted fields unchanged. An explicit null clears optional fields.
      if (value !== previous) changes[key] = value || null
    }
    setError('')
    if (!Object.keys(changes).length) return setEditing(false)
    setBusy(true)
    try {
      const result = await authApi.updateProfile(changes)
      if (!sameAccount(owner)) return
      if (!result.user || ownerOf(result.user) !== owner) throw new Error()
      useUserStore.getState().setUserInfo(result.user)
      setNotice(en ? 'Profile saved.' : '个人信息已保存。')
      setEditing(false)
    } catch (err) {
      setError(authErrorMessage(err, en ? 'Could not save changes.' : '保存失败，请重试。'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="page-frame account-page">
      <header className="page-top">
        <div>
          <p className="page-kicker"><UserRound size={15} />{en ? 'Account' : '账号管理'}</p>
          <h1 className="page-title">{t('profile.title')}</h1>
        </div>
        {!editing && <PasswordDialog owner={owner} onSuccess={() => setNotice(t('profile.passwordChanged'))} />}
      </header>

      <section className="panel account-panel">
        <div className="account-summary">
          <span aria-hidden="true" className="account-initial">{Array.from(user.username)[0]?.toUpperCase()}</span>
          <h2 className="font-heading text-lg min-w-0 flex-1">{user.username}</h2>
          {!editing && <button type="button" className="quiet-action" disabled={!ready}
            onClick={() => { setEditing(true); setNotice(''); setError('') }}>
            <Pencil size={15} />{t('profile.edit')}
          </button>}
        </div>
        {notice && <p role="status" className="account-success">{notice}</p>}
        {!ready && (error ? (
          <div className="flex gap-3 items-center">
            <p className="account-error" role="alert">{error}</p>
            <button className="quiet-action" onClick={() => { setError(''); setRetry(retry + 1) }}>{t('common.retry')}</button>
          </div>
        ) : <p role="status" className="account-hint">{t('common.loading')}</p>)}
        {editing ? (
          <form onSubmit={save} aria-busy={busy}>
            <fieldset className="account-fields account-grid" disabled={busy}>
              <div className="account-field">
                <label htmlFor="username">{t('profile.username')}</label>
                <input id="username" name="username" autoComplete="username" required maxLength={150} defaultValue={fields.username} />
              </div>
              <div className="account-field">
                <label htmlFor="email">{t('profile.email')}</label>
                <input id="email" readOnly value={user.email} aria-describedby="email-note" />
                <small id="email-note" className="flex items-center gap-1"><LockKeyhole size={12} />
                  {en ? 'Your sign-in email is read-only.' : '登录邮箱仅供查看。'}
                </small>
              </div>
              <PhoneField initial={fields.telephone} />
              <div className="account-field">
                <label htmlFor="gender">{t('profile.gender')}</label>
                <select id="gender" name="gender" defaultValue={fields.gender}>
                  <option value="">{empty}</option>
                  <option value="1">{t('profile.male')}</option>
                  <option value="2">{t('profile.female')}</option>
                  {fields.gender && !['1', '2'].includes(fields.gender) && <option value={fields.gender}>{fields.gender}</option>}
                </select>
              </div>
              <div className="account-field col-span-full">
                <label htmlFor="bio">{t('profile.bio')}</label>
                <textarea id="bio" name="bio" rows={4} maxLength={4096} defaultValue={fields.bio} />
              </div>
              {error && <p className="account-error col-span-full" role="alert">{error}</p>}
              <div className="col-span-full flex justify-end gap-3">
                <button className="quiet-action" type="button" onClick={() => { setEditing(false); setError('') }}>
                  {t('profile.cancel')}
                </button>
                <button className="primary-action" type="submit">{busy ? t('common.loading') : t('profile.save')}</button>
              </div>
            </fieldset>
          </form>
        ) : (
          <dl className="account-grid">
            {rows.map(([label, value]) => (
              <div key={label} className="last:col-span-full">
                <dt>{label}</dt>
                <dd className="whitespace-pre-wrap">{value || <span className="account-hint">{empty}</span>}</dd>
              </div>
            ))}
          </dl>
        )}
      </section>
    </div>
  )
}
