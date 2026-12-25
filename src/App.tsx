import { useState } from 'react'
import { LayoutGroup, MotionConfig, motion } from 'framer-motion'
import { Navigate as RouterNavigate, Route as RouterRoute, Routes, useLocation, useNavigate } from 'react-router-dom'

import { AppTopBar } from './components/layout/AppTopBar'
import { TaoRouteProvider } from './context/TaoRouteContext'
import { exampleTrade, type NetworkId } from './data/mockData'
import JobsLogs from './pages/jobs-logs'
import Landing from './pages/landing'
import LimitOrders from './pages/limit-orders'
import PoolExplorer from './pages/pool-explorer'
import Portfolio from './pages/portfolio'
import Rebalancer from './pages/rebalancer'
import TwapRouter from './pages/twap-router'
import { appPages, type AppRoute, type AppScreenProps, type Navigate, type TradeDraft } from './types/routes'

const tabIndexOf = (pathname: string) => appPages.findIndex((p) => p.route === pathname)

const FOCUS_EASE: [number, number, number, number] = [0.16, 1, 0.3, 1]

function AppWorkspace({ appProps }: { appProps: AppScreenProps }) {
  const location = useLocation()
  const currentIndex = tabIndexOf(location.pathname)
  const activeRoute = (appPages[currentIndex]?.route ?? '/app/pools') as AppRoute

  return (
    <div className="min-h-screen overflow-x-clip bg-canvas font-sans text-ink">
      <AppTopBar
        route={activeRoute}
        network={appProps.network ?? 'testnet'}
        onNetworkChange={appProps.onNetworkChange}
        onNavigate={appProps.onNavigate}
      />
      <motion.div
        key={location.pathname}
        initial={{ opacity: 0, scale: 0.992, filter: 'blur(4px)' }}
        animate={{ opacity: 1, scale: 1, filter: 'blur(0px)' }}
        transition={{ duration: 0.2, ease: FOCUS_EASE }}
        className="w-full will-change-[transform,opacity,filter]"
      >
        <Routes location={location}>
          <RouterRoute path="pools" element={<PoolExplorer {...appProps} />} />
          <RouterRoute path="twap" element={<TwapRouter {...appProps} />} />
          <RouterRoute path="limits" element={<LimitOrders {...appProps} />} />
          <RouterRoute path="rebalancer" element={<Rebalancer {...appProps} />} />
          <RouterRoute path="portfolio" element={<Portfolio {...appProps} />} />
          <RouterRoute path="jobs" element={<JobsLogs {...appProps} />} />
          <RouterRoute path="*" element={<RouterNavigate to="/app/pools" replace />} />
        </Routes>
      </motion.div>
    </div>
  )
}

const LAST_NETWORK_KEY = 'lexeme:lastNetwork'

function readLastNetwork(): NetworkId {
  try {
    return localStorage.getItem(LAST_NETWORK_KEY) === 'finney' ? 'finney' : 'testnet'
  } catch {
    return 'testnet'
  }
}

const LAST_NETUID_KEY = 'lexeme:lastNetuid'

function readLastNetuid(): number {
  try {
    const raw = localStorage.getItem(LAST_NETUID_KEY)
    const parsed = raw ? Number(raw) : NaN
    return Number.isFinite(parsed) && parsed > 0 ? parsed : exampleTrade.netuid
  } catch {
    return exampleTrade.netuid
  }
}

export default function App() {
  const routerNavigate = useNavigate()
  const location = useLocation()
  const [appNetwork, setAppNetwork] = useState<NetworkId>(readLastNetwork)
  const [trade, setTrade] = useState<TradeDraft>(() => ({
    netuid: readLastNetuid(),
  }))
  const isApp = location.pathname.startsWith('/app')
  // The landing page always shows testnet. That is not the user's choice, so it never replaces the saved one.
  const network = isApp ? appNetwork : 'testnet'

  const chooseNetwork = (next: NetworkId) => {
    setAppNetwork(next)
    try {
      localStorage.setItem(LAST_NETWORK_KEY, next)
    } catch {
      // Ignore storage errors
    }
  }

  const navigate: Navigate = (next, nextTrade) => {
    // A subnet picked on the landing page is a testnet one, so open it there. Only for this visit: the saved choice stays.
    if (!isApp && nextTrade?.netuid !== undefined) setAppNetwork('testnet')
    if (nextTrade) {
      if (nextTrade.netuid !== undefined) {
        try {
          localStorage.setItem(LAST_NETUID_KEY, String(nextTrade.netuid))
        } catch {
          // Ignore storage errors
        }
      }
      setTrade((current) => ({
        netuid: nextTrade.netuid ?? current.netuid,
        amountTao: nextTrade.amountTao ?? current.amountTao,
        side: nextTrade.side,
        watcherKind: nextTrade.watcherKind,
      }))
    } else {
      setTrade((current) =>
        current.side !== undefined || current.watcherKind !== undefined
          ? { netuid: current.netuid, amountTao: current.amountTao }
          : current
      )
    }
    routerNavigate(next)
    if (window.scrollY > 0) window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const appProps: AppScreenProps = {
    network,
    onNetworkChange: chooseNetwork,
    trade,
    onNavigate: navigate,
  }

  return (
    <MotionConfig reducedMotion="user">
      <TaoRouteProvider network={network} setNetwork={chooseNetwork}>
        <LayoutGroup>
          {isApp ? (
            <motion.div
              key="app-shell"
              initial={{ opacity: 0.92, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.28, ease: FOCUS_EASE }}
              className="will-change-[transform,opacity]"
            >
              <Routes location={location}>
                <RouterRoute path="/app/*" element={<AppWorkspace appProps={appProps} />} />
                <RouterRoute path="*" element={<RouterNavigate to="/app/pools" replace />} />
              </Routes>
            </motion.div>
          ) : (
            <motion.div
              key="landing-shell"
              initial={{ opacity: 0.92, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.26, ease: FOCUS_EASE }}
              className="will-change-[transform,opacity]"
            >
              <Routes location={location}>
                <RouterRoute path="/" element={<Landing onNavigate={navigate} />} />
                <RouterRoute path="*" element={<RouterNavigate to="/" replace />} />
              </Routes>
            </motion.div>
          )}
        </LayoutGroup>
      </TaoRouteProvider>
    </MotionConfig>
  )
}
