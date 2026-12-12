import { Navigate, useLocation, Link } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { PageLoader, EmptyState, Button } from '../components/ui'
import { ShieldOff } from 'lucide-react'

/**
 * Role + permission aware route guard.
 *
 *  <ProtectedRoute allowRoles={['admin']}>…</ProtectedRoute>
 *  <ProtectedRoute permission="orders.update">…</ProtectedRoute>
 */
export function ProtectedRoute({ allowRoles, permission, children }) {
  const { user, profile, loading, isBanned, hasPermission, role, isAdmin, isSuperAdmin } = useAuth()
  const location = useLocation()

  if (loading) return <PageLoader label="Checking your session…" />

  if (!user) {
    return <Navigate to="/login" state={{ from: location.pathname + location.search }} replace />
  }

  if (isBanned) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center bg-ink-50 p-4">
        <EmptyState
          icon={ShieldOff}
          title="Account suspended"
          description="This account has been suspended by platform administrators. If you believe this is a mistake, contact support@mtaura.com."
          action={
            <Link to="/" className="text-sm font-semibold text-primary-600 hover:underline">
              ← Back to storefront
            </Link>
          }
        />
      </div>
    )
  }

  // Role gate
  if (allowRoles && role && !allowRoles.includes(role)) {
    const homeByRole = {
      admin: '/admin',
      super_admin: '/super-admin',
      customer: '/account',
    }
    const redirect = homeByRole[role] || '/login'
    return <Navigate to={redirect} replace />
  }

  // Permission gate
  if (permission && !hasPermission(permission)) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center p-4">
        <EmptyState
          icon={ShieldOff}
          title="You do not have access to this area"
          description={`Your role (${role || 'unknown'}) is missing the "${permission}" permission. Ask a Super Admin to grant it from the Roles & Permissions console.`}
          action={
            <Button variant="outline" onClick={() => window.history.back()}>
              Go back
            </Button>
          }
        />
      </div>
    )
  }

  return children
}

/** Redirect signed-in users away from auth pages to their dashboard home. */
export function RedirectIfAuthenticated({ children }) {
  const { user, isAdmin, isSuperAdmin, loading } = useAuth()
  if (loading) return <PageLoader label="Loading…" />
  if (user) {
    if (isSuperAdmin) return <Navigate to="/super-admin" replace />
    if (isAdmin) return <Navigate to="/admin" replace />
    return <Navigate to="/account" replace />
  }
  return children
}
