import { useState } from 'react'
import { ErrorMessage } from '../../components/ui'
import './customer.css'

interface CustomerSignInProps {
  isPending: boolean
  error: Error | null
  onSubmit: (email: string) => void
}

export function CustomerSignIn({
  isPending,
  error,
  onSubmit,
}: CustomerSignInProps) {
  const [email, setEmail] = useState('')

  return (
    <main className="panel sign-in">
      <form
        onSubmit={(event) => {
          event.preventDefault()
          onSubmit(email.trim().toLowerCase())
        }}
      >
        <h2>Authorization</h2>
        <p className="hint">
          We use the delivery country and currency stored in your profile.
        </p>
        <div className="field">
          <label htmlFor="email">Customer email</label>
          <input
            id="email"
            type="email"
            required
            autoComplete="email"
            placeholder="yourname@example.com"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        </div>
        <ErrorMessage error={error} />
        <button
          type="submit"
          className="button button-primary button-block sign-in-submit"
          disabled={isPending}
        >
          {isPending ? 'Looking up customer…' : 'Continue'}
        </button>
      </form>
    </main>
  )
}
