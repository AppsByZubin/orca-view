import { lazy, Suspense } from 'react'
import { Route, Routes } from 'react-router'
import { StateMessage } from '@/components/common'
import { AppShell } from '@/components/layout/AppShell'
import { useAuth } from '@/lib/auth'
import LoginPage from '@/pages/LoginPage'

// Each page is its own download, fetched the first time you open it.
const DashboardPage = lazy(() => import('@/pages/DashboardPage'))
const PositionsPage = lazy(() => import('@/pages/PositionsPage'))
const OrdersPage = lazy(() => import('@/pages/OrdersPage'))
const CustomOrderPage = lazy(() => import('@/pages/CustomOrderPage'))
const ScannerPage = lazy(() => import('@/pages/ScannerPage'))
const ChainPage = lazy(() => import('@/pages/ChainPage'))
const EventsPage = lazy(() => import('@/pages/EventsPage'))
const ModelPage = lazy(() => import('@/pages/ModelPage'))
const ProbabilityPage = lazy(() => import('@/pages/ProbabilityPage'))
const SystemPage = lazy(() => import('@/pages/SystemPage'))
const TokensPage = lazy(() => import('@/pages/TokensPage'))

export default function App() {
  // Nothing behind the login renders - or calls the API - until signed in.
  // Whatever URL you came in on is kept, so you land there after login.
  const { session } = useAuth()
  if (!session) return <LoginPage />
  return (
    <AppShell>
      <Suspense fallback={<StateMessage kind="loading" />}>
        <Routes>
          <Route path="/" element={<DashboardPage />} />
          <Route path="/positions" element={<PositionsPage />} />
          <Route path="/orders" element={<OrdersPage />} />
          <Route path="/orders/custom" element={<CustomOrderPage />} />
          <Route path="/scanner" element={<ScannerPage />} />
          <Route path="/chain" element={<ChainPage />} />
          <Route path="/events" element={<EventsPage />} />
          <Route path="/model" element={<ModelPage />} />
          <Route path="/model/probability" element={<ProbabilityPage />} />
          <Route path="/system" element={<SystemPage />} />
          <Route path="/tokens" element={<TokensPage />} />
          <Route path="*" element={<DashboardPage />} />
        </Routes>
      </Suspense>
    </AppShell>
  )
}
