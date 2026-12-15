import { supabase, getErrorMessage } from '../lib/supabase'
import { ROLE_DEFAULT_PERMISSIONS } from '../constants'

/**
 * Authentication + profile + role-permission service.
 */

export const authService = {
  async getSession() {
    return supabase.auth.getSession()
  },

  onAuthStateChange(callback) {
    return supabase.auth.onAuthStateChange(callback)
  },

  async signUp({ email, password, fullName, phone }) {
    const { data, error } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: {
        data: {
          full_name: fullName?.trim() || '',
          phone: phone?.trim() || '',
        },
      },
    })
    if (error) return { error: getErrorMessage(error) }
    return { data }
  },

  async signIn(email, password) {
    const { data, error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    })
    if (error) return { error: getErrorMessage(error) }

    // Fetch profile and block banned accounts immediately
    const userId = data.user?.id
    if (userId) {
      const { data: profile } = await supabase.from('profiles').select('*').eq('id', userId).single()
      if (profile?.status === 'banned') {
        await supabase.auth.signOut()
        return { error: 'This account has been suspended. Contact mtaurastore@gmail.com for help.' }
      }
    }
    return { data }
  },

  async signOut() {
    await supabase.auth.signOut()
  },

  async sendPasswordReset(email) {
    const redirectTo = `${window.location.origin}/login`
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo })
    if (error) return { error: getErrorMessage(error) }
    return {}
  },

  async updatePassword(newPassword) {
    const { error } = await supabase.auth.updateUser({ password: newPassword })
    if (error) return { error: getErrorMessage(error) }
    return {}
  },

  async getProfile(userId) {
    const { data, error } = await supabase.from('profiles').select('*').eq('id', userId).single()
    if (error) return { error: getErrorMessage(error) }
    return { data }
  },

  async updateProfile(userId, patch) {
    const { data, error } = await supabase
      .from('profiles')
      .update(patch)
      .eq('id', userId)
      .select()
      .single()
    if (error) return { error: getErrorMessage(error) }
    return { data }
  },

  /**
   * Fetch the permission keys granted to a role.
   * Reads role_permissions → permissions from the database; falls back to
   * the built-in defaults when the tables are not reachable.
   */
  async getPermissionsForRole(role, roleId) {
    if (role === 'super_admin') return ROLE_DEFAULT_PERMISSIONS.super_admin
    if (roleId) {
      const { data, error } = await supabase
        .from('role_permissions')
        .select('permissions(key)')
        .eq('role_id', roleId)
      if (!error && Array.isArray(data)) {
        const keys = data.map((row) => row.permissions?.key).filter(Boolean)
        if (keys.length > 0) return keys
      }
    }
    return ROLE_DEFAULT_PERMISSIONS[role] || []
  },

  /** Update the avatar (expects a public URL). */
  async updateAvatar(userId, avatarUrl) {
    return this.updateProfile(userId, { avatar_url: avatarUrl })
  },
}
