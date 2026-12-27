import { useState } from 'react'
import { Outlet } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { Eye, EyeOff } from 'lucide-react'
import DokiMark from '../components/common/DokiMark'
import './account.css'

export function PasswordField({ name, label, current = false }: {
  name: string
  label: string
  current?: boolean
}) {
  const { i18n } = useTranslation()
  const en = i18n.resolvedLanguage === 'en-US'
  const [visible, setVisible] = useState(false)
  const action = visible ? (en ? 'Hide ' : '隐藏') : (en ? 'Show ' : '显示')
  return (
    <div className="account-field">
      <label htmlFor={name}>{label}</label>
      <div className="account-password">
        <input id={name} name={name} type={visible ? 'text' : 'password'} required
          minLength={current ? 1 : 8} maxLength={1024}
          autoComplete={current ? 'current-password' : 'new-password'} />
        <button type="button" className="icon-action" aria-label={action + label}
          onClick={() => setVisible(!visible)}>
          {visible ? <EyeOff size={17} /> : <Eye size={17} />}
        </button>
      </div>
    </div>
  )
}

export function PhoneField({ initial = '' }: { initial?: string }) {
  const { t, i18n } = useTranslation()
  const en = i18n.resolvedLanguage === 'en-US'
  const hint = en ? 'Include the country code, e.g. +1 202 555 0100' : '请带上国际区号，如 +86 138 0000 0000'
  return (
    <div className="account-field">
      <label htmlFor="telephone">{t('auth.phone')} <small>{en ? '(optional)' : '（选填）'}</small></label>
      <input id="telephone" name="telephone" type="tel" maxLength={32} autoComplete="tel"
        pattern={String.raw` *\+[ \-]*[1-9](?:[ \-]*[0-9]){6,14}[ \-]*`}
        title={hint} aria-describedby="telephone-hint" defaultValue={initial} />
      <small id="telephone-hint">{hint}</small>
    </div>
  )
}

export default function AuthLayout() {
  const { t } = useTranslation()
  return (
    <main className="auth-page">
      <div className="panel auth-card">
        <div className="auth-brand font-heading"><DokiMark size={36} /> {t('app.name')}</div>
        <Outlet />
      </div>
    </main>
  )
}
