import { useTranslation } from 'react-i18next'

export default function ChatWelcome() {
  const { t } = useTranslation()
  return (
    <div className="chat-welcome">
      <svg viewBox="0 0 250 86" fill="none" aria-hidden="true">
        <defs>
          <linearGradient id="doki-wave">
            <stop stopColor="var(--leaf)" /><stop offset=".45" stopColor="var(--brand)" /><stop offset="1" stopColor="var(--leaf)" />
          </linearGradient>
        </defs>
        {Array.from({ length: 22 }, (_, i) => (
          <path key={i} stroke="url(#doki-wave)" strokeWidth="1.35" strokeLinecap="round"
            d={`M${13 + i} 57 C74 ${80 - 2.8 * i}, 73 ${-70 + 6 * i}, 124 44 S182 ${-17 + 4 * i}, ${239 - i} 25`} />
        ))}
      </svg>
      <h2>{t('desk.welcome')}</h2>
    </div>
  )
}
