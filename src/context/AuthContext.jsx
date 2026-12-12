import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabase'
import { authService } from '../services/authService'
import { ROLE_DEFAULT_PERMISSIONS, ROLES } from '../constants'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null)
  const [profile, setProfile] = useState(null)
  const [permissions, setPermissions] = useState([])
  const [loading, setLoading] = useState(true) // initial session/profile hydration

  // Load the profile + role permissions for a given user id
  const hydrateUser = useCallback(async (user) => {
    if (!user) {
      setProfile(null)
      setPermissions([])
      return
    }
    const result = await authService.getProfile(user.id)
    if (result.data) {
      setProfile(result.data)
      const permsResult = await authService.getPermissionsForRole(result.data.role, result.data.role_id)

      // Merge per-admin page grants (admin_permissions) — the Super Admin
      // console grants specific dashboard pages to specific admins.
      let granted = permsResult
      if (result.data.role === 'admin') {
        try {
          const { data: extra } = await supabase
            .from('admin_permissions')
            .select('permission')
            .eq('admin_id', user.id)
          const extraKeys = (extra || []).map((r) => r.permission).filter(Boolean)
          granted = Array.from(new Set([...(permsResult || []), ...extraKeys]))
        } catch {
          // table not reachable — fall back to role permissions only
        }
      }
      setPermissions(granted)
    } else {
      if (result.error) {
        // Surface profile-load problems (e.g. wrong role data, RLS issues) in
        // the console instead of silently downgrading the user to "customer".
        console.warn('MT Aura: profile load failed —', result.error)
      }
      // Profile row missing (e.g. trigger absent) — build a minimal local profile
      setProfile({
        id: user.id,
        email: user.email,
        full_name: user.user_metadata?.full_name || 'New User',
        role: ROLES.CUSTOMER,
        status: 'active',
        avatar_url: null,
      })
      setPermissions(ROLE_DEFAULT_PERMISSIONS[ROLES.CUSTOMER])
    }
  }, [])

  // Initial session load + auth state listener
  useEffect(() => {
    let mounted = true

    authService.getSession().then(async ({ data }) => {
      if (!mounted) return
      setSession(data.session || null)
      await hydrateUser(data.session?.user || null)
      if (mounted) setLoading(false)
    })

    const { data: sub } = authService.onAuthStateChange(async (event, newSession) => {
      if (!mounted) return
      setSession(newSession)
      if (event === 'SIGNED_OUT') {
        setProfile(null)
        setPermissions([])
        setLoading(false)
        return
      }
      if (event === 'USER_UPDATED') {
        await hydrateUser(newSession?.user)
        setLoading(false)
        return
      }
      if (newSession?.user) {
        await hydrateUser(newSession.user)
      } else {
        setProfile(null)
        setPermissions([])
      }
      setLoading(false)
    })

    return () => {
      mounted = false
      sub?.subscription?.unsubscribe?.()
    }
  }, [hydrateUser])

  const signOut = useCallback(async () => {
    await authService.signOut()
    setSession(null)
    setProfile(null)
    setPermissions([])
  }, [])

  const refreshProfile = useCallback(async () => {
    if (session?.user) await hydrateUser(session.user)
  }, [session, hydrateUser])

  // Derived helpers
  const role = profile?.role || null
  const isCustomer = role === ROLES.CUSTOMER
  const isAdmin = role === ROLES.ADMIN
  const isSuperAdmin = role === ROLES.SUPER_ADMIN
  const isStaff = isAdmin || isSuperAdmin
  const isBanned = profile?.status === 'banned'

  const hasPermission = useCallback(
    (key) => {
      if (isSuperAdmin) return true
      return permissions.includes(key)
    },
    [isSuperAdmin, permissions]
  )

  const value = useMemo(
    () => ({
      session,
      user: session?.user || null,
      profile,
      role,
      permissions,
      loading,
      isCustomer,
      isAdmin,
      isSuperAdmin,
      isStaff,
      isBanned,
      hasPermission,
      refreshProfile,
      signOut,
    }),
    [session, profile, role, permissions, loading, isCustomer, isAdmin, isSuperAdmin, isStaff, isBanned, hasPermission, refreshProfile, signOut]
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>')
  return ctx
}
