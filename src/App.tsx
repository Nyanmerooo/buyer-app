import { useEffect, useState, type FormEvent } from 'react'
import type { Session } from '@supabase/supabase-js'
import {
  BellRing,
  ClipboardList,
  FileDown,
  FilePlus2,
  KeyRound,
  Library,
  ListPlus,
  LogOut,
  Menu,
  Moon,
  PackageCheck,
  Settings as SettingsIcon,
  ShoppingCart,
  Sun,
  TriangleAlert,
  Users as UsersIcon,
  type LucideIcon,
} from 'lucide-react'
import { supabase } from './supabase'
import { ROLE_LABEL, canCreatePo, go, toLoginEmail, type Profile, type Role } from './api'
import { BRAND } from './brand'
import { useUI, Loading } from './ui'
import OrderList from './OrderList'
import OrderForm from './OrderForm'
import OrderDetail from './OrderDetail'
import Receive, { ReceiveHome } from './Receive'
import Settings from './Settings'
import Catalog from './Catalog'
import Users from './Users'
import ChangePassword from './ChangePassword'
import Export from './Export'
import MisaExport from './MisaExport'
import KhoReports from './KhoReports'
import Requests from './Requests'
import NeedBuy from './NeedBuy'
import QuickSearch from './QuickSearch'
import { useBarcodeScanner } from './scanner'

const openScanned = (token: string) => go(`/receive/${token}`)

function useHashRoute() {
  const [hash, setHash] = useState(location.hash)
  useEffect(() => {
    const onChange = () => setHash(location.hash)
    window.addEventListener('hashchange', onChange)
    return () => window.removeEventListener('hashchange', onChange)
  }, [])
  return hash.replace(/^#/, '') || '/'
}

export default function App() {
  const [session, setSession] = useState<Session | null>(null)
  const [ready, setReady] = useState(false)

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session)
      setReady(true)
    })
    const { data } = supabase.auth.onAuthStateChange((_event, s) => setSession(s))
    return () => data.subscription.unsubscribe()
  }, [])

  if (!ready) return <Loading />
  return session ? (
    <Shell
      key={session.user.id}
      userId={session.user.id}
      email={session.user.email ?? ''}
      mustChange={session.user.user_metadata?.must_change_password === true}
    />
  ) : (
    <Login />
  )
}

function Logo() {
  return <div className="logo">{BRAND.logo ? <img src={BRAND.logo} alt={BRAND.name} /> : BRAND.name.charAt(0).toUpperCase()}</div>
}

function Login() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    const { error } = await supabase.auth.signInWithPassword({ email: toLoginEmail(email), password })
    setBusy(false)
    if (error) setError('Sai tên đăng nhập hoặc mật khẩu')
  }

  return (
    <div className="login">
      <div className="login-card">
        <div className="login-brand">
          <Logo />
          <div>
            <b>{BRAND.name}</b>
            <span>{BRAND.tagline}</span>
          </div>
        </div>
        <form className="form" onSubmit={handleSubmit}>
          <label>
            Tên đăng nhập
            <input value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus autoCapitalize="none" autoCorrect="off" />
          </label>
          <label>
            Mật khẩu
            <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required />
          </label>
          {error && <div className="banner bad">{error}</div>}
          <button className="primary" type="submit" disabled={busy} style={{ padding: '11px 14px' }}>
            {busy ? 'Đang đăng nhập...' : 'Đăng nhập'}
          </button>
        </form>
      </div>
    </div>
  )
}

type NavItem = { to: string; label: string; short: string; icon: LucideIcon; active: (route: string) => boolean }
type NavGroup = { label?: string; items: NavItem[] }

const NAV = {
  list: { to: '/', label: 'Danh sách PO', short: 'PO', icon: ClipboardList, active: (r) => r === '/' || r.startsWith('/po') } as NavItem,
  create: { to: '/new', label: 'Tạo PO', short: 'Tạo PO', icon: FilePlus2, active: (r) => r.startsWith('/new') } as NavItem,
  kho: { to: '/kho-reports', label: 'PO kho báo thiếu', short: 'Thiếu hàng', icon: TriangleAlert, active: (r) => r.startsWith('/kho-reports') } as NavItem,
  receive: { to: '/receive', label: 'Nhận hàng', short: 'Nhận hàng', icon: PackageCheck, active: (r) => r.startsWith('/receive') } as NavItem,
  requests: { to: '/requests', label: 'Đề xuất mua', short: 'Đề xuất mua', icon: ListPlus, active: (r) => r.startsWith('/requests') } as NavItem,
  needBuy: { to: '/need-buy', label: 'Kho đề xuất mua', short: 'Kho cần mua', icon: ShoppingCart, active: (r) => r.startsWith('/need-buy') } as NavItem,
  catalog: { to: '/catalog', label: 'Danh mục', short: 'Danh mục', icon: Library, active: (r) => r.startsWith('/catalog') } as NavItem,
  users: { to: '/users', label: 'Người dùng', short: 'Người dùng', icon: UsersIcon, active: (r) => r.startsWith('/users') } as NavItem,
  export: { to: '/export', label: 'Xuất dữ liệu', short: 'Xuất', icon: FileDown, active: (r) => r.startsWith('/export') } as NavItem,
  settings: { to: '/settings', label: 'Cài đặt', short: 'Cài đặt', icon: SettingsIcon, active: (r) => r.startsWith('/settings') } as NavItem,
  misa: { to: '/misa', label: 'Xuất MISA', short: 'Xuất MISA', icon: FileDown, active: (r) => r.startsWith('/misa') } as NavItem,
}

function navFor(role: Role | null): NavGroup[] {
  if (role === 'admin') {
    return [
      { label: 'Công việc', items: [NAV.list] },
      { label: 'Từ kho', items: [NAV.needBuy, NAV.kho] },
      { label: 'Quản trị', items: [NAV.catalog, NAV.users, NAV.export, NAV.settings] },
    ]
  }
  if (role === 'purchaser') {
    return [
      { label: 'Công việc', items: [NAV.list, NAV.create, NAV.catalog] },
      { label: 'Từ kho', items: [NAV.needBuy, NAV.kho] },
    ]
  }
  if (role === 'receiver') return [{ items: [NAV.receive, NAV.requests, NAV.misa] }]
  return []
}

const initials = (name: string) => {
  const parts = name.trim().split(/\s+/)
  return (parts[parts.length - 1]?.charAt(0) ?? '?').toUpperCase()
}

function Shell({ userId, email, mustChange }: { userId: string; email: string; mustChange: boolean }) {
  const [profile, setProfile] = useState<Profile | null>(null)
  const [error, setError] = useState('')
  const [menuOpen, setMenuOpen] = useState(false)
  const [navOpen, setNavOpen] = useState(false)
  const [khoPending, setKhoPending] = useState(0)
  const [needBuyCount, setNeedBuyCount] = useState(0)
  const route = useHashRoute()
  const ui = useUI()

  useEffect(() => {
    supabase
      .from('profiles')
      .select('id, full_name, role, active')
      .eq('id', userId)
      .single()
      .then(({ data, error }) => (error ? setError(error.message) : setProfile(data as Profile)))
  }, [userId])

  useBarcodeScanner(openScanned, !mustChange && profile?.active === true && profile.role !== null)

  // Số PO kho báo không giao thêm và chưa xử lý, hiện trên menu của admin và thu mua.
  const role = profile?.role ?? null
  useEffect(() => {
    if (profile?.active !== true || (role !== 'admin' && role !== 'purchaser')) return
    supabase
      .from('kho_reports')
      .select('id', { count: 'exact', head: true })
      .eq('pending', true)
      .then(({ count }) => setKhoPending(count ?? 0))
    supabase
      .from('purchase_request_board')
      .select('id', { count: 'exact', head: true })
      .eq('status', 'open')
      .then(({ count }) => setNeedBuyCount(count ?? 0))
  }, [profile?.active, role, route])

  useEffect(() => {
    setNavOpen(false)
    setMenuOpen(false)
  }, [route])

  useEffect(() => {
    if (!menuOpen) return
    const close = () => setMenuOpen(false)
    window.addEventListener('click', close)
    return () => window.removeEventListener('click', close)
  }, [menuOpen])

  if (error) return <div className="content error">{error}</div>
  if (!profile) return <Loading />

  const isReceiver = role === 'receiver'
  const canCreate = canCreatePo(role)
  const usable = profile.active && role !== null

  let content
  let m: RegExpMatchArray | null
  if (mustChange) {
    content = <ChangePassword email={email} forced />
  } else if (route === '/account') {
    content = <ChangePassword email={email} />
  } else if (!usable) {
    content = <p className="banner bad">Tài khoản chưa được cấp quyền hoặc đã bị khóa. Vui lòng liên hệ IT.</p>
  } else if ((m = route.match(/^\/receive\/([0-9a-fA-F-]{36})$/))) {
    content = <Receive key={m[1]} token={m[1].toLowerCase()} profile={profile} />
  } else if (route === '/receive') {
    content = <ReceiveHome />
  } else if (route === '/requests' && isReceiver) {
    content = <Requests key={route} />
  } else if (route === '/misa' && isReceiver) {
    content = (
      <>
        <div className="page-head">
          <h2>Xuất MISA</h2>
        </div>
        <MisaExport />
      </>
    )
  } else if (isReceiver) {
    content = <ReceiveHome />
  } else if (route === '/new' && canCreate) {
    content = <OrderForm mode={{ kind: 'create' }} />
  } else if ((m = route.match(/^\/new\/request\/([\d-]+)\/(\d+)$/)) && canCreate) {
    content = <OrderForm key={route} mode={{ kind: 'request', lineIds: m[1].split('-').map(Number), supplierId: Number(m[2]) }} />
  } else if ((m = route.match(/^\/new\/(replace|short)\/(\d+)$/)) && canCreate) {
    content = <OrderForm key={route} mode={{ kind: m[1] as 'replace' | 'short', id: Number(m[2]) }} />
  } else if ((m = route.match(/^\/po\/(\d+)\/edit$/)) && canCreate) {
    content = <OrderForm key={route} mode={{ kind: 'edit', id: Number(m[1]) }} />
  } else if (route === '/settings' && role === 'admin') {
    content = <Settings />
  } else if (route === '/catalog' && (role === 'admin' || role === 'purchaser')) {
    content = <Catalog />
  } else if (route === '/kho-reports' && (role === 'admin' || role === 'purchaser')) {
    content = <KhoReports key={route} />
  } else if (route === '/need-buy' && (role === 'admin' || role === 'purchaser')) {
    content = <NeedBuy key={route} canAct={canCreate} />
  } else if (route === '/users' && role === 'admin') {
    content = <Users meId={profile.id} />
  } else if (route === '/export' && role === 'admin') {
    content = <Export />
  } else if ((m = route.match(/^\/po\/(\d+)$/))) {
    content = <OrderDetail key={m[1]} orderId={Number(m[1])} profile={profile} />
  } else {
    content = <OrderList canCreate={canCreate} defaultFilter={role === 'admin' ? 'all' : 'open'} />
  }

  const groups = usable && !mustChange ? navFor(role) : []
  // Kho và thu mua dùng điện thoại nhiều: thanh tab dưới cùng thay cho menu ẩn.
  const bottomItems = role === 'receiver' || role === 'purchaser' ? groups.flatMap((g) => g.items) : []
  const badgeFor = (to: string) => (to === NAV.kho.to ? khoPending : to === NAV.needBuy.to ? needBuyCount : 0)

  return (
    <div className={`app${bottomItems.length ? ' has-bottom-nav' : ''}`}>
      <aside className={`sidebar${navOpen ? ' open' : ''}`}>
        <a className="sidebar-brand" href={isReceiver ? '#/receive' : '#/'} style={{ textDecoration: 'none' }}>
          <Logo />
          <div>
            <b>{BRAND.name}</b>
            <span>{BRAND.tagline}</span>
          </div>
        </a>
        <nav className="nav">
          {groups.map((g, i) => (
            <div key={i}>
              {g.label && <div className="nav-label">{g.label}</div>}
              {g.items.map((it) => (
                <a key={it.to} href={`#${it.to}`} className={it.active(route) ? 'active' : ''}>
                  <it.icon size={18} />
                  {it.label}
                  {it.to === NAV.kho.to && khoPending > 0 && <span className="nav-badge">{khoPending}</span>}
                  {it.to === NAV.needBuy.to && needBuyCount > 0 && <span className="nav-badge info">{needBuyCount}</span>}
                </a>
              ))}
            </div>
          ))}
        </nav>
      </aside>
      <div className={`sidebar-backdrop${navOpen ? ' open' : ''}`} onClick={() => setNavOpen(false)} />

      <div className="main">
        <header className="topbar">
          <button className="icon-btn menu-btn" aria-label="Mở menu" onClick={() => setNavOpen(true)}>
            <Menu size={20} />
          </button>
          {usable && !mustChange && !isReceiver && <QuickSearch />}
          <div className="spacer" />
          <button className="icon-btn" aria-label="Đổi giao diện sáng / tối" title={ui.theme === 'dark' ? 'Chế độ sáng' : 'Chế độ tối'} onClick={ui.toggleTheme}>
            {ui.theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
          </button>
          <div className="user-menu" onClick={(e) => e.stopPropagation()}>
            <button className="user-chip" onClick={() => setMenuOpen((v) => !v)}>
              <span className="avatar">{initials(profile.full_name)}</span>
              <span className="who">
                <b>{profile.full_name}</b>
                <span>{role ? ROLE_LABEL[role] : 'Chưa có vai trò'}</span>
              </span>
            </button>
            {menuOpen && (
              <div className="dropdown">
                <a href="#/account">
                  <KeyRound size={16} /> Đổi mật khẩu
                </a>
                <button
                  onClick={async () => {
                    await supabase.auth.signOut()
                    go('/')
                  }}
                >
                  <LogOut size={16} /> Đăng xuất
                </button>
              </div>
            )}
          </div>
        </header>
        <main className="content">{content}</main>
      </div>
      {bottomItems.length > 0 && (
        <nav className="bottom-nav" aria-label="Chuyển màn hình">
          {bottomItems.map((it) => (
            <a key={it.to} href={`#${it.to}`} className={it.active(route) ? 'active' : ''}>
              <it.icon size={22} />
              <span>{it.short}</span>
              {badgeFor(it.to) > 0 && <span className={`bn-badge${it.to === NAV.needBuy.to ? ' info' : ''}`}>{badgeFor(it.to)}</span>}
            </a>
          ))}
        </nav>
      )}
    </div>
  )
}
