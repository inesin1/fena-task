import type { ValidatedCoupon } from '@fena/shared'
import { useMutation } from '@tanstack/react-query'
import { useState } from 'react'
import { api } from '../../api'
import { ErrorMessage } from '../../components/ui'

interface CouponFieldProps {
  customerEmail: string
  coupon: ValidatedCoupon | null
  applies: boolean
  onChange: (coupon: ValidatedCoupon | null) => void
}

export function CouponField({
  customerEmail,
  coupon,
  applies,
  onChange,
}: CouponFieldProps) {
  const [code, setCode] = useState('')
  const validateCoupon = useMutation({
    mutationFn: api.validateCoupon,
    onSuccess: (validated) => {
      onChange(validated)
      setCode('')
    },
  })

  if (coupon) {
    return (
      <div className="field">
        <span className="field-label">Coupon</span>
        <div className="coupon-applied">
          <span>
            <strong>{coupon.code}</strong> · {coupon.discountPercentage}% off{' '}
            {coupon.category ? `${coupon.category} items` : 'all items'}
          </span>
          <button
            type="button"
            className="button button-ghost"
            onClick={() => onChange(null)}
          >
            Remove
          </button>
        </div>
        {!applies && (
          <p className="hint">
            Applies only to {coupon.category} items. Add one to use it.
          </p>
        )}
      </div>
    )
  }

  return (
    <form
      className="field"
      onSubmit={(event) => {
        event.preventDefault()
        validateCoupon.mutate({ email: customerEmail, code: code.trim() })
      }}
    >
      <label htmlFor="coupon">Coupon code</label>
      <div className="coupon-form">
        <input
          id="coupon"
          placeholder="If you have a coupon, enter it here"
          value={code}
          onChange={(event) => {
            setCode(event.target.value)
            validateCoupon.reset()
          }}
        />
        <button
          type="submit"
          className="button"
          disabled={!code.trim() || validateCoupon.isPending}
        >
          {validateCoupon.isPending ? 'Checking…' : 'Apply'}
        </button>
      </div>
      <ErrorMessage error={validateCoupon.error} />
    </form>
  )
}
