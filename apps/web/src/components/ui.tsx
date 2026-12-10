export function StatusBadge({
  label,
  value,
}: {
  label?: string
  value: string
}) {
  return (
    <span className={`badge badge-${value}`}>
      {label && (
        <span className="badge-label">
          {label}
          <span className="visually-hidden">: </span>
        </span>
      )}
      {value}
    </span>
  )
}

export function ErrorMessage({ error }: { error: Error | null }) {
  if (!error) return null
  return (
    <p className="alert alert-error" role="alert">
      {error.message}
    </p>
  )
}
