export default function DokiMark({ size = 32 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" fill="none" aria-hidden="true" className="shrink-0">
      <path fill="var(--brand)" fillRule="evenodd" d="M4 7a3 3 0 0 1 3-3h12a16 16 0 0 1 0 32H7a3 3 0 0 1-3-3zm9 5v16h6a8 8 0 0 0 0-16z" />
      <path fill="var(--leaf)" d="M23 15C23 6 29 2 38 2c0 9-6 13-15 13Z" />
    </svg>
  )
}
