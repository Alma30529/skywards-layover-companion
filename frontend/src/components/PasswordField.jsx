import { useState } from 'react'

// Password input with a Show / Hide button, matching the login page.
export default function PasswordField({ id, label, value, onChange, autoComplete, hint }) {
  const [shown, setShown] = useState(false)
  return (
    <div className="mt-4">
      <label htmlFor={id} className="block text-sm font-medium">{label}</label>
      <div className="relative mt-1">
        <input
          id={id}
          type={shown ? 'text' : 'password'}
          required
          autoComplete={autoComplete}
          value={value}
          onChange={onChange}
          className="h-11 w-full rounded-lg border border-gray-400 px-3 pr-16"
        />
        <button
          type="button"
          onClick={() => setShown((s) => !s)}
          aria-label={shown ? `Hide ${label.toLowerCase()}` : `Show ${label.toLowerCase()}`}
          aria-pressed={shown}
          className="absolute right-1 top-0 flex h-11 min-w-11 items-center justify-center px-2 text-sm font-medium underline"
        >
          {shown ? 'Hide' : 'Show'}
        </button>
      </div>
      {hint && <p className="mt-1 text-xs text-gray-600">{hint}</p>}
    </div>
  )
}
