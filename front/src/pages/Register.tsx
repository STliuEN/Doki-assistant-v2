import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { ArrowRight } from 'lucide-react'
import { authApi, authErrorMessage } from '../api/auth'
import { PasswordField, PhoneField } from '../layouts/AuthLayout'
import { useUserStore } from '../stores/useUserStore'

export default function Register() {
  const { t, i18n } = useTranslation()
  const en = i18n.resolvedLanguage === 'en-US'
  const navigate = useNavigate()
  const login = useUserStore((s) => s.login)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const hint = en ? 'Use at least 8 characters.' : '密码至少需要 8 个字符。'

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (loading) return
    const data = new FormData(event.currentTarget)
    const username = String(data.get('username') ?? '').trim()
    const email = String(data.get('email') ?? '').trim()
    const telephone = String(data.get('telephone') ?? '').trim()
    const password = String(data.get('password') ?? '')
    const confirmPassword = String(data.get('confirm_password') ?? '')
    if (!username || !email) return setError(en ? 'Enter a username and email.' : '请填写用户名和邮箱。')
    if (Array.from(password).length < 8) return setError(hint)
    if (password !== confirmPassword) return setError(en ? 'Passwords do not match.' : '两次输入的密码不一致。')
    setLoading(true)
    setError('')
    try {
      const res = await authApi.register({
        username, email, password, confirm_password: confirmPassword,
        ...(telephone && { telephone }),
      })
      login(res.token, res.user)
      navigate('/', { replace: true })
    } catch (err) {
      setError(authErrorMessage(err, en ? 'Could not create your account. Try again.' : '注册失败，请重试。'))
    } finally {
      setLoading(false)
    }
  }

  return (
    <>
      <h1 className="page-title">{en ? 'Create an account' : '创建账号'}</h1>
      <form onSubmit={handleSubmit} aria-busy={loading}>
        <fieldset className="account-fields" disabled={loading}>
          <div className="account-field">
            <label htmlFor="username">{t('auth.username')}</label>
            <input id="username" name="username" required maxLength={150} autoComplete="username"
              autoCapitalize="none" spellCheck={false} />
          </div>
          <div className="account-field">
            <label htmlFor="email">{t('auth.email')}</label>
            <input id="email" name="email" type="email" required maxLength={254} autoComplete="email" />
          </div>
          <PhoneField />
          <div>
            <PasswordField name="password" label={t('auth.password')} />
            <small>{hint}</small>
          </div>
          <PasswordField name="confirm_password" label={t('auth.confirmPassword')} />
          {error && <p className="account-error" role="alert">{error}</p>}
          <button type="submit" className="primary-action">
            {loading ? t('common.loading') : t('auth.register')} <ArrowRight size={16} />
          </button>
        </fieldset>
      </form>
      <p className="auth-switch">{t('auth.hasAccount')} <Link to="/login">{t('auth.login')}</Link></p>
    </>
  )
}
