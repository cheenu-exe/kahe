import { ChangePasswordPage } from '../features/auth/ChangePasswordPage';
import { useEffect, useState } from 'react';
import { ArrowDownToLine, CalendarDays, ChartNoAxesCombined, ClipboardCheck, FileSpreadsheet, LayoutDashboard, Settings2, ShieldCheck, Users, LogOut } from 'lucide-react';
import { BrandMark } from '../components/BrandMark';
import { LoginPage } from '../features/auth/LoginPage';
import { DiscoveryPage } from '../features/discovery/DiscoveryPage';
import { HackathonDetailsPage } from '../features/discovery/HackathonDetailsPage';
import { clearDiscoveryCache, getCachedHackathonDetails, prefetchDiscovery } from '../features/discovery/DiscoveryPage';
import './app.css';
import { WorkspacePage, Overview, type WorkspaceRoute } from '../features/workspace/WorkspacePage';
import '../features/workspace/workspace.css';

type Page = 'Dashboard' | 'Hackathon discovery' | 'Participant data collection' | 'Student registry' | 'Verification queue' | 'Reports' | 'Integrations' | 'Import & collection logs' | 'Admin settings' | 'My participation' | 'Submit evidence';
const nav: { label: Page; icon: typeof LayoutDashboard }[] = [
  { label: 'Dashboard', icon: LayoutDashboard }, { label: 'Hackathon discovery', icon: CalendarDays },
  { label: 'Participant data collection', icon: FileSpreadsheet }, { label: 'Student registry', icon: Users },
  { label: 'Verification queue', icon: ClipboardCheck }, { label: 'Reports', icon: ChartNoAxesCombined },
  { label: 'Integrations', icon: Settings2 }, { label: 'Import & collection logs', icon: ArrowDownToLine }, { label: 'Admin settings', icon: ShieldCheck }, { label: 'My participation', icon: ClipboardCheck }, { label: 'Submit evidence', icon: FileSpreadsheet },
];
type SignedInUser = { id: number; email: string; display_name: string; role: string; must_change_password: boolean };
function eventIdFromPath() { const match = window.location.pathname.match(/^\/hackathons\/([^/]+)\/?$/); if (!match) return null; try { return decodeURIComponent(match[1]); } catch { return null; } }
export function App() {
  const [page, setPage] = useState<Page>('Dashboard'); const [detailId, setDetailId] = useState<string | null>(() => eventIdFromPath());
  const [user, setUser] = useState<SignedInUser | null>(null); const [checking, setChecking] = useState(true); const [mobileMenu, setMobileMenu] = useState(false);
  useEffect(() => { fetch('/api/auth/me', { credentials: 'same-origin' }).then(r => r.ok ? r.json() : null).then(data => { const authenticatedUser = data?.user ?? null; setUser(authenticatedUser); if (authenticatedUser && !authenticatedUser.must_change_password) void prefetchDiscovery(); }).catch(() => setUser(null)).finally(() => setChecking(false)); }, []);
  useEffect(() => { const onPopState = () => { const id = eventIdFromPath(); setDetailId(id); if (!id) setPage('Hackathon discovery'); }; window.addEventListener('popstate', onPopState); return () => window.removeEventListener('popstate', onPopState); }, []);
  function navigate(pageName: Page) { if (eventIdFromPath()) window.history.pushState({}, '', '/'); setDetailId(null); setPage(pageName); setMobileMenu(false); }
  function openDetails(id: string) { window.history.pushState({ detailRoute: true }, '', `/hackathons/${encodeURIComponent(id)}`); setDetailId(id); setPage('Hackathon discovery'); window.scrollTo(0, 0); }
  function closeDetails() { if (window.history.state?.detailRoute) window.history.back(); else { window.history.pushState({ detailRoute: false }, '', '/'); setDetailId(null); setPage('Hackathon discovery'); } }
  async function signOut() {
    const csrf = document.cookie.split('; ').find(item => item.startsWith('kahe_csrf='))?.split('=').slice(1).join('=');
    await fetch('/api/auth/logout', { method: 'POST', credentials: 'same-origin', headers: csrf ? { 'X-CSRF-Token': decodeURIComponent(csrf) } : {} }).catch(() => undefined);
    clearDiscoveryCache();
    setUser(null); navigate('Dashboard');
  }
  if (checking) return <div className="login-page"><div className="login-card loading-card"><BrandMark/><p>Checking secure session…</p></div></div>;
  if (!user) return <LoginPage onAuthenticated={async () => { const r = await fetch('/api/auth/me', { credentials: 'same-origin' }); if (r.ok) { const d = await r.json(); setUser(d.user); if (!d.user.must_change_password) void prefetchDiscovery(); } }} />;
  if (user.must_change_password) return <ChangePasswordPage onSignOut={signOut} onChanged={()=>{setUser({...user,must_change_password:false});void prefetchDiscovery();}}/>;
  const studentPages = ['My participation', 'Submit evidence'];
  const staffNav = nav.filter(n => !studentPages.includes(n.label));
  const allowed = user.role === 'admin' ? staffNav : user.role === 'coordinator' || user.role === 'trainer' ? staffNav.filter(n => n.label !== 'Admin settings') : user.role === 'viewer' ? staffNav.filter(n => ['Dashboard', 'Hackathon discovery', 'Reports'].includes(n.label)) : nav.filter(n => ['Dashboard', 'Hackathon discovery', ...studentPages].includes(n.label));
  const shownPage = detailId ? 'Hackathon discovery' : allowed.some(n => n.label === page) ? page : 'Dashboard';
  const display = (p: Page) => ({ 'Dashboard': 'Overview', 'Hackathon discovery': 'Discover hackathons', 'Participant data collection': 'Participant collection', 'Reports': 'Reports and analytics', 'Import & collection logs': 'Import and collection logs' } as Partial<Record<Page,string>>)[p] || p;
  return <div className="app-shell"><aside className={`app-nav ${mobileMenu ? 'is-open' : ''}`}><div className="workspace-brand"><BrandMark compact/><button className="button-secondary drawer-close" onClick={() => setMobileMenu(false)}>Close</button></div><div className="nav-section-label">WORKSPACE</div><nav>{allowed.map(({ label, icon: Icon }) => <button className={`nav-item ${shownPage === label ? 'active' : ''}`} key={label} onClick={() => navigate(label)}><Icon size={17} strokeWidth={1.8}/><span>{display(label)}</span>{label === 'Verification queue' && <span className="nav-count">—</span>}</button>)}</nav><div className="nav-bottom"><div className="profile-mini"><div className="avatar">{user.display_name.charAt(0).toUpperCase()}</div><div><strong>{user.display_name}</strong><small>{user.role} · {user.email}</small></div></div><button className="button-secondary workspace-signout" onClick={signOut}><LogOut size={15}/> Sign out</button></div></aside>{mobileMenu && <button className="drawer-overlay" aria-label="Close navigation" onClick={() => setMobileMenu(false)}/> }
    <main className="main-area"><section className="page-content"><div className="workspace-heading"><div><h1>{display(shownPage)}</h1><p>{shownPage === 'Dashboard' ? (user.role === 'student' ? 'Find opportunities and follow your evidence submissions.' : 'Track opportunities and student participation across KAHE.') : shownPage === 'Hackathon discovery' ? 'Browse opportunities from supported platforms and register with the organizer.' : ({'Participant data collection':'Collect registration records for a selected event.','Student registry':'Institutional email identifies each student uniquely.','Verification queue':'Review evidence and track decisions across submissions.','Reports':'Filter institutional reports by event and time period.','Integrations':'Manage authorized registration connections and see discovery coverage.','Import & collection logs':'Trace uploads and platform collection attempts.','Admin settings':'Manage institutional accounts, permissions and audit history.','My participation':'View your own evidence and participation history.','Submit evidence':'Use either a registration email or a certificate.'} as Partial<Record<Page,string>>)[shownPage]}</p></div><button className="button-secondary workspace-menu" onClick={() => setMobileMenu(true)}>Menu</button></div>
        {detailId ? <HackathonDetailsPage id={detailId} onBack={closeDetails} initialEvent={getCachedHackathonDetails(detailId)}/> : shownPage === 'Dashboard' ? <Overview admin={user.role === 'admin'} student={user.role === 'student'} navigate={navigate} allowed={allowed.map(n=>n.label)}/> : shownPage === 'Hackathon discovery' ? <DiscoveryPage onViewDetails={openDetails}/> : <WorkspacePage admin={user.role === 'admin'} key={shownPage} page={shownPage as WorkspaceRoute} navigate={navigate}/>}
      </section></main></div>;
}