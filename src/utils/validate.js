/** Lightweight form validation helpers — return error message strings or null. */

export function isEmail(value) {
  if (!value) return 'Email is required.'
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim())) return 'Enter a valid email address.'
  return null
}

export function isPhone(value) {
  if (!value) return 'Phone number is required.'
  if (!/^[+()\-\s\d]{7,20}$/.test(value.trim())) return 'Enter a valid phone number.'
  return null
}

export function isPassword(value, min = 6) {
  if (!value) return 'Password is required.'
  if (value.length < min) return `Password must be at least ${min} characters.`
  return null
}

export function isRequired(value, label = 'This field') {
  if (value === null || value === undefined) return `${label} is required.`
  if (typeof value === 'string' && value.trim() === '') return `${label} is required.`
  return null
}

export function isNumber(value, label = 'This field') {
  if (value === '' || value === null || value === undefined) return `${label} is required.`
  const num = Number(value)
  if (Number.isNaN(num)) return `${label} must be a number.`
  return null
}

export function isPositiveNumber(value, label = 'This field') {
  const err = isNumber(value, label)
  if (err) return err
  if (Number(value) < 0) return `${label} cannot be negative.`
  return null
}

export function isUrl(value, label = 'This field') {
  if (!value) return null // URLs may be optional
  try {
    const u = new URL(value)
    if (!['http:', 'https:', 'data:'].includes(u.protocol)) return `${label} must start with http(s)://`
    return null
  } catch {
    return `${label} must be a valid URL.`
  }
}

/**
 * Validate a values object against a rules map:
 * validateForm(values, { email: (v) => isEmail(v), name: (v) => isRequired(v, 'Name') })
 * Returns an errors object — empty when everything passes.
 */
export function validateForm(values, rules) {
  const errors = {}
  for (const [field, rule] of Object.entries(rules)) {
    const error = rule(values[field], values)
    if (error) errors[field] = error
  }
  return errors
}
