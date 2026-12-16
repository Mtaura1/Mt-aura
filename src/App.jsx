import { BrowserRouter, Routes, Route, useLocation } from 'react-router-dom'
import { useEffect } from 'react'
import { supabaseConfig } from './lib/supabase'
import ConfigRequired from './components/shared/ConfigRequired'
import { ToastProvider } from './context/ToastContext'
import { AuthProvider } from './context/AuthContext'
import { CartProvider } from './context/CartContext'
import { WishlistProvider } from './context/WishlistContext'
import { ProtectedRoute, RedirectIfAuthenticated } from './routes/ProtectedRoute'

import MarketLayout from './layouts/MarketLayout'
import AuthLayout from './layouts/AuthLayout'
import CustomerLayout from './layouts/CustomerLayout'
import AdminLayout from './layouts/AdminLayout'
import SuperAdminLayout from './layouts/SuperAdminLayout'

import Home from './pages/public/Home'
import Products from './pages/public/Products'
import ProductDetail from './pages/public/ProductDetail'
import CategoryPage from './pages/public/CategoryPage'
import SearchResults from './pages/public/SearchResults'
import About from './pages/public/About'
import Contact from './pages/public/Contact'
import FAQ from './pages/public/FAQ'
import Login from './pages/public/Login'
import Register from './pages/public/Register'
import ForgotPassword from './pages/public/ForgotPassword'
import Terms from './pages/public/Terms'
import Privacy from './pages/public/Privacy'
import TrackOrder from './pages/public/TrackOrder'
import FlashSale from './pages/public/FlashSale'
import NotFound from './pages/public/NotFound'

import CustomerDashboard from './pages/customer/Dashboard'
import CustomerProfile from './pages/customer/Profile'
import CustomerOrders from './pages/customer/Orders'
import CustomerOrderDetail from './pages/customer/OrderDetail'
import Cart from './pages/customer/Cart'
import Wishlist from './pages/customer/Wishlist'
import CustomerAddresses from './pages/customer/Addresses'
import CustomerReviews from './pages/customer/Reviews'
import CustomerReturns from './pages/customer/Returns'
import CustomerNotifications from './pages/customer/Notifications'
import CustomerSupport from './pages/customer/Support'
import AccountSettings from './pages/customer/AccountSettings'

import AdminDashboard from './pages/admin/Dashboard'
import AdminProducts from './pages/admin/Products'
import AdminProductForm from './pages/admin/ProductForm'
import AdminInventory from './pages/admin/Inventory'
import AdminOrders from './pages/admin/Orders'
import AdminOrderDetail from './pages/admin/OrderDetail'
import AdminCustomers from './pages/admin/Customers'
import AdminReturns from './pages/admin/Returns'
import AdminSupport from './pages/admin/Support'
import AdminReports from './pages/admin/Reports'
import AdminProfile from './pages/admin/Profile'
import AdminSettings from './pages/admin/Settings'
import AdminFlashSales from './pages/admin/FlashSales'
import AdminFeaturedProducts from './pages/admin/FeaturedProducts'
import AdminEmailCenter from './pages/admin/EmailCenter'
import AdminReviews from './pages/admin/Reviews'
import ErrorBoundary from './components/shared/ErrorBoundary'

import SuperDashboard from './pages/superadmin/Dashboard'
import SuperUsers from './pages/superadmin/Users'
import SuperAdmins from './pages/superadmin/Admins'
import SuperRoles from './pages/superadmin/Roles'
import SuperPermissions from './pages/superadmin/Permissions'
import SuperAccess from './pages/superadmin/Access'
import SuperProducts from './pages/superadmin/Products'
import SuperCategories from './pages/superadmin/Categories'
import SuperOrders from './pages/superadmin/Orders'
import SuperPayments from './pages/superadmin/Payments'
import SuperRefunds from './pages/superadmin/Refunds'
import SuperInventory from './pages/superadmin/Inventory'
import SuperPromotions from './pages/superadmin/Promotions'
import SuperBanners from './pages/superadmin/Banners'
import SuperFlashSales from './pages/superadmin/FlashSales'
import SuperFeaturedProducts from './pages/superadmin/FeaturedProducts'
import SuperAnalytics from './pages/superadmin/Analytics'
import SuperReports from './pages/superadmin/Reports'
import SuperAuditLogs from './pages/superadmin/AuditLogs'
import SuperSettings from './pages/superadmin/Settings'

function ScrollToTop() {
  const { pathname } = useLocation()
  useEffect(() => {
    window.scrollTo({ top: 0 })
  }, [pathname])
  return null
}

export default function App() {
  // Fail fast with an actionable setup screen when the Supabase variables are
  // missing/malformed in this build (e.g. deployed before env vars were set).
  if (!supabaseConfig.ok) {
    return <ConfigRequired config={supabaseConfig} />
  }

  return (
    <ToastProvider>
      <AuthProvider>
        <CartProvider>
          <WishlistProvider>
            <BrowserRouter>
              <ErrorBoundary>
              <ScrollToTop />
              <Routes>
                {/* ── Public storefront ─────────────────────────────── */}
                <Route element={<MarketLayout />}>
                  <Route path="/" element={<Home />} />
                  <Route path="/products" element={<Products />} />
                  <Route path="/flash-sale" element={<FlashSale />} />
                  <Route path="/product/:slug" element={<ProductDetail />} />
                  <Route path="/category/:slug" element={<CategoryPage />} />
                  <Route path="/search" element={<SearchResults />} />
                  <Route path="/about" element={<About />} />
                  <Route path="/contact" element={<Contact />} />
                  <Route path="/faq" element={<FAQ />} />
                  <Route path="/terms" element={<Terms />} />
                  <Route path="/privacy" element={<Privacy />} />
                  {/* Guest checkout — placing an order does not require an account */}
                  <Route path="/cart" element={<Cart />} />
                  {/* Public order tracking (order number + phone) */}
                  <Route path="/track" element={<TrackOrder />} />
                </Route>

                {/* ── Auth pages ────────────────────────────────────── */}
                <Route element={<AuthLayout />}>
                  <Route
                    path="/login"
                    element={
                      <RedirectIfAuthenticated>
                        <Login />
                      </RedirectIfAuthenticated>
                    }
                  />
                  <Route
                    path="/register"
                    element={
                      <RedirectIfAuthenticated>
                        <Register />
                      </RedirectIfAuthenticated>
                    }
                  />
                  <Route
                    path="/forgot-password"
                    element={
                      <RedirectIfAuthenticated>
                        <ForgotPassword />
                      </RedirectIfAuthenticated>
                    }
                  />
                </Route>

                {/* ── Customer dashboard ────────────────────────────── */}
                <Route
                  element={
                    <ProtectedRoute allowRoles={['customer']}>
                      <CustomerLayout />
                    </ProtectedRoute>
                  }
                >
                  <Route path="/account" element={<CustomerDashboard />} />
                  <Route path="/account/profile" element={<CustomerProfile />} />
                  <Route path="/account/orders" element={<CustomerOrders />} />
                  <Route path="/account/orders/:id" element={<CustomerOrderDetail />} />
                  <Route path="/account/wishlist" element={<Wishlist />} />
                  <Route path="/account/addresses" element={<CustomerAddresses />} />
                  <Route path="/account/reviews" element={<CustomerReviews />} />
                  <Route path="/account/returns" element={<CustomerReturns />} />
                  <Route path="/account/notifications" element={<CustomerNotifications />} />
                  <Route path="/account/support" element={<CustomerSupport />} />
                  <Route path="/account/settings" element={<AccountSettings />} />
                </Route>

                {/* ── Admin dashboard ───────────────────────────────── */}
                {/* super_admin passes too — the Super Admin has totally
                    editable access to everything admins can do. */}
                <Route
                  element={
                    <ProtectedRoute allowRoles={['admin', 'super_admin']}>
                      <AdminLayout />
                    </ProtectedRoute>
                  }
                >
                  <Route path="/admin" element={<AdminDashboard />} />
                  <Route
                    path="/admin/products"
                    element={
                      <ProtectedRoute permission="products.view">
                        <AdminProducts />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/admin/products/new"
                    element={
                      <ProtectedRoute permission="products.create">
                        <AdminProductForm />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/admin/products/:id/edit"
                    element={
                      <ProtectedRoute permission="products.edit">
                        <AdminProductForm />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/admin/inventory"
                    element={
                      <ProtectedRoute permission="inventory.manage">
                        <AdminInventory />
                      </ProtectedRoute>
                    }
                  />
                  {/* Featured Products — every admin can curate the storefront
                      strip (products.edit is an admin role default). */}
                  <Route
                    path="/admin/featured-products"
                    element={
                      <ProtectedRoute permission="products.edit">
                        <AdminFeaturedProducts />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/admin/orders"
                    element={
                      <ProtectedRoute permission="orders.view">
                        <AdminOrders />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/admin/orders/:id"
                    element={
                      <ProtectedRoute permission="orders.view">
                        <AdminOrderDetail />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/admin/customers"
                    element={
                      <ProtectedRoute permission="customers.view">
                        <AdminCustomers />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/admin/returns"
                    element={
                      <ProtectedRoute permission="returns.handle">
                        <AdminReturns />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/admin/support"
                    element={
                      <ProtectedRoute permission="support.handle">
                        <AdminSupport />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/admin/reports"
                    element={
                      <ProtectedRoute permission="reports.view">
                        <AdminReports />
                      </ProtectedRoute>
                    }
                  />
                  {/* Platform pages — visible only when the Super Admin grants
                      the matching permission in the Page Access console. */}
                  <Route
                    path="/admin/categories"
                    element={
                      <ProtectedRoute permission="categories.manage">
                        <SuperCategories />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/admin/payments"
                    element={
                      <ProtectedRoute permission="payments.manage">
                        <SuperPayments />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/admin/refunds"
                    element={
                      <ProtectedRoute permission="refunds.manage">
                        <SuperRefunds />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/admin/promotions"
                    element={
                      <ProtectedRoute permission="promotions.manage">
                        <SuperPromotions />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/admin/flash-sales"
                    element={
                      <ProtectedRoute permission={['flash_sales.manage', 'promotions.manage']}>
                        <AdminFlashSales />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/admin/banners"
                    element={
                      <ProtectedRoute permission="banners.manage">
                        <SuperBanners />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/admin/reviews"
                    element={
                      <ProtectedRoute permission="reviews.moderate">
                        <AdminReviews />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/admin/analytics"
                    element={
                      <ProtectedRoute permission="analytics.view">
                        <SuperAnalytics />
                      </ProtectedRoute>
                    }
                  />
                  <Route path="/admin/profile" element={<AdminProfile />} />
                  <Route path="/admin/settings" element={<AdminSettings />} />
                  <Route
                    path="/admin/email"
                    element={
                      <ProtectedRoute permission="email.manage">
                        <AdminEmailCenter />
                      </ProtectedRoute>
                    }
                  />
                </Route>

                {/* ── Super Admin console ───────────────────────────── */}
                <Route
                  element={
                    <ProtectedRoute allowRoles={['super_admin']}>
                      <SuperAdminLayout />
                    </ProtectedRoute>
                  }
                >
                  <Route path="/super-admin" element={<SuperDashboard />} />
                  <Route path="/super-admin/users" element={<SuperUsers />} />
                  <Route path="/super-admin/admins" element={<SuperAdmins />} />
                  <Route path="/super-admin/roles" element={<SuperRoles />} />
                  <Route path="/super-admin/permissions" element={<SuperPermissions />} />
                  <Route path="/super-admin/access" element={<SuperAccess />} />
                  <Route path="/super-admin/products" element={<SuperProducts />} />
                  {/* Full product editor inside the Super Admin console — the
                      Super Admin can do everything an admin can do, without
                      being bounced into the admin dashboard. */}
                  <Route path="/super-admin/products/new" element={<AdminProductForm />} />
                  <Route path="/super-admin/products/:id/edit" element={<AdminProductForm />} />
                  <Route path="/super-admin/categories" element={<SuperCategories />} />
                  <Route path="/super-admin/orders" element={<SuperOrders />} />
                  <Route path="/super-admin/payments" element={<SuperPayments />} />
                  <Route path="/super-admin/refunds" element={<SuperRefunds />} />
                  <Route path="/super-admin/inventory" element={<SuperInventory />} />
                  <Route path="/super-admin/promotions" element={<SuperPromotions />} />
                  <Route path="/super-admin/banners" element={<SuperBanners />} />
                  <Route path="/super-admin/flash-sales" element={<SuperFlashSales />} />
                  <Route path="/super-admin/featured-products" element={<SuperFeaturedProducts />} />
                  <Route path="/super-admin/analytics" element={<SuperAnalytics />} />
                  <Route path="/super-admin/reports" element={<SuperReports />} />
                  <Route path="/super-admin/audit-logs" element={<SuperAuditLogs />} />
                  <Route path="/super-admin/settings" element={<SuperSettings />} />
                  <Route path="/super-admin/email" element={<AdminEmailCenter />} />
                  <Route path="/super-admin/support" element={<AdminSupport />} />
                </Route>

                {/* ── 404 ───────────────────────────────────────────── */}
                <Route path="*" element={<NotFound />} />
              </Routes>
              </ErrorBoundary>
            </BrowserRouter>
          </WishlistProvider>
        </CartProvider>
      </AuthProvider>
    </ToastProvider>
  )
}
