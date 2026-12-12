import { Link } from 'react-router-dom'
import { Compass } from 'lucide-react'
import { LinkButton } from '../../components/ui'

export default function NotFound() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-ink-50 px-4 text-center">
      <span className="flex h-20 w-20 items-center justify-center rounded-3xl bg-primary-50">
        <Compass className="h-10 w-10 text-primary-500" />
      </span>
      <p className="mt-6 font-display text-7xl font-extrabold text-primary-600">404</p>
      <h1 className="mt-2 font-display text-2xl font-bold text-ink-900">This page wandered off</h1>
      <p className="mt-2 max-w-md text-sm text-ink-500">
        The page you are looking for does not exist or has been moved. Let's get you back to the good stuff.
      </p>
      <div className="mt-7 flex gap-3">
        <LinkButton to="/" variant="primary">Back to home</LinkButton>
        <LinkButton to="/products" variant="outline">Browse products</LinkButton>
      </div>
    </div>
  )
}
