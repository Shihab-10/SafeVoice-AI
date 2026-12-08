import './landing-glass.css';
import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { AnimatePresence, motion, MotionConfig, type Variants } from 'framer-motion';
import { Mic, MicOff, Copy, Share2, 
  Activity, ArrowDownLeft, ArrowLeft, ArrowRight, ArrowUpRight, Bell, Check,
  CheckCircle2, ChevronDown, CircleHelp, Clock3, Compass, FileText, HeartHandshake,
  Home, LifeBuoy, LockKeyhole, LogOut, Map, MapPin, Menu, MessageCircle, Navigation,
  Plus, Route, Send, Settings, Shield, ShieldAlert, ShieldCheck, Sparkles, UserRound,
  Users, X, Zap, CalendarDays, UploadCloud, Search, SlidersHorizontal, AlertTriangle,
  CheckCheck, Globe2, ExternalLink, MoreHorizontal, Eye, EyeOff, Building2, LocateFixed, Mail, PhoneCall, RefreshCw,
} from 'lucide-react';
import { Link, NavLink, Navigate, Route as RouterRoute, Routes, useLocation, useNavigate } from 'react-router-dom';
import { apiRequest } from './lib/api';
// SAFEVOICE_PHASE4_MAP
import { LiveRiskMap, IncidentAreaPicker, type MapCell } from './components/LiveRiskMap';

type IconType = typeof Home;
type ToastState = { title: string; body?: string } | null;
type SafeVoiceUser = {
  id: string; fullName: string; email: string; username?: string | null; role: 'user' | 'admin' | 'reviewer';
  mustChangePassword?: boolean; preferredLanguage: 'en' | 'bn'; privateMode: boolean; safetyNotifications: boolean;
};
type ReportItem = { id: string; category: string; area: string; date: string; status: string; anonymous?: boolean; description?: string; occurredAt?: string | null };
type ContactItem = { id: string; name: string; relation: string; method: string; status: string; initials: string; color: string; consentStatus?: string; inviteExpiresAt?: string | null };
type InvitationIssue = { inviteToken: string; inviteExpiresAt: string };
type JourneyItem = { id: string; destination: string; origin: string; arrival: string; active: boolean; needsAttention?: boolean; checkedIn: boolean; status: string; contactId: string; contactName: string; expectedArrivalAt: string };
type ActivityItem = { id: string; type: string; title: string; detail: string; createdAt: string; icon: IconType; time: string; tone: string };
type NotificationItem = { id: string; title: string; body: string; type: string; read: boolean; createdAt: string };
type EmergencyInput = { note: string; locationIncluded: boolean; locationAccuracyMeters: number | null; contactIds: string[] };
type EmergencyRecipient = { id: string; contactId: string; name: string; method: string; channel: 'whatsapp' | 'email'; shareStatus: 'prepared' | 'opened' };
type EmergencyAlert = { id: string; eventStatus: 'active' | 'resolved' | 'cancelled'; note: string; locationIncluded: boolean; locationAccuracyMeters: number | null; createdAt: string; resolvedAt: string | null; deliveryChannel: string; externalDelivery: false; recipients: EmergencyRecipient[] };
type EmergencyLocation = { latitude: number; longitude: number; accuracy: number };

const navItems: { label: string; to: string; icon: IconType }[] = [
  { label: 'Home', to: '/', icon: Home },
  { label: 'Risk map', to: '/map', icon: Map },
  { label: 'Activity', to: '/activity', icon: FileText },
  { label: 'Guide', to: '/guide', icon: Sparkles },
];

type CreateReportInput = { mapCell?: MapCell | null; category: string; description: string; area: string; occurredAt: string; anonymous: boolean; consent: boolean; file: File | null };

const initialActivities: ActivityItem[] = [];
const initialContacts: ContactItem[] = [];
const initialReports: ReportItem[] = [];

function initialsFor(name: string) {
  return name.trim().split(/\s+/).map((part) => part[0]).join('').slice(0, 2).toUpperCase() || 'SV';
}
function iconForActivity(type: string): IconType {
  if (type.includes('emergency')) return ShieldAlert;
  if (type.includes('journey')) return Route;
  if (type.includes('contact')) return Users;
  if (type.includes('alert') || type.includes('notification')) return Bell;
  if (type.includes('report')) return FileText;
  return ShieldCheck;
}
function toneForActivity(type: string) {
  if (type.includes('emergency')) return 'rose';
  if (type.includes('journey')) return 'green';
  if (type.includes('contact')) return 'sand';
  if (type.includes('report')) return 'rose';
  return 'lilac';
}
function displayTime(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
}

function useToast() {
  const [toast, setToast] = useState<ToastState>(null);
  const showToast = (title: string, body?: string) => {
    setToast({ title, body });
    window.setTimeout(() => setToast(null), 3200);
  };
  return { toast, showToast, dismissToast: () => setToast(null) };
}

const toolItems: { label: string; to: string; icon: IconType }[] = [
  { label: 'Report incident', to: '/report', icon: FileText },
  { label: 'Safe Journey', to: '/journey', icon: Route },
  { label: 'Trusted Circle', to: '/trusted', icon: Users },
];

const mobileNavItems: { label: string; to: string; icon: IconType; primary?: boolean }[] = [
  { label: 'Home', to: '/', icon: Home },
  { label: 'Map', to: '/map', icon: Map },
  { label: 'Report', to: '/report', icon: Plus, primary: true },
  { label: 'Activity', to: '/activity', icon: FileText },
  { label: 'Guide', to: '/guide', icon: Sparkles },
];

function SideLink({ to, label, icon: Icon, end, dot, onNavigate }: { to: string; label: string; icon: IconType; end?: boolean; dot?: boolean; onNavigate: () => void }) {
  return (
    <NavLink to={to} end={end} onClick={onNavigate} className={({ isActive }) => `sb-link ${isActive ? 'active' : ''}`}>
      {({ isActive }) => (
        <>
          {isActive && <motion.span layoutId="sb-active" className="sb-active-pill" transition={{ type: 'spring', stiffness: 420, damping: 36 }} />}
          <span className="sb-link-icon"><Icon size={19} strokeWidth={1.8} /></span>
          <span className="sb-link-text">{label}</span>
          {dot && <span className="sb-dot" aria-hidden="true" />}
        </>
      )}
    </NavLink>
  );
}

function App() {
  const location = useLocation();
  const navigate = useNavigate();
  const { toast, showToast, dismissToast } = useToast();
  const [emergencyOpen, setEmergencyOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [notificationOpen, setNotificationOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [user, setUser] = useState<SafeVoiceUser | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState('');
  const [activities, setActivities] = useState<ActivityItem[]>(initialActivities);
  const [reports, setReports] = useState<ReportItem[]>(initialReports);
  const [contacts, setContacts] = useState<ContactItem[]>(initialContacts);
  const [journey, setJourney] = useState<JourneyItem | null>(null);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [activeEmergency, setActiveEmergency] = useState<EmergencyAlert | null>(null);

  useEffect(() => {
    apiRequest<{ user: SafeVoiceUser }>('/auth/me')
      .then((result) => setUser(result.user))
      .catch(() => setUser(null))
      .finally(() => setAuthReady(true));
  }, []);

  useEffect(() => {
    if (!user || user.mustChangePassword) return;
    let active = true;
    Promise.all([
      apiRequest<ReportItem[]>('/reports/mine'),
      apiRequest<ContactItem[]>('/contacts'),
      apiRequest<Array<Omit<ActivityItem, 'icon' | 'time' | 'tone'>>>('/activity'),
      apiRequest<JourneyItem | null>('/journeys/current'),
      apiRequest<NotificationItem[]>('/notifications'),
      apiRequest<EmergencyAlert | null>('/emergency/active'),
    ]).then(([reportRows, contactRows, activityRows, currentJourney, notificationRows, emergencyAlert]) => {
      if (!active) return;
      setReports(reportRows);
      setContacts(contactRows);
      setActivities(activityRows.map((item) => ({ ...item, icon: iconForActivity(item.type), time: displayTime(item.createdAt), tone: toneForActivity(item.type) })));
      setJourney(currentJourney);
      setNotifications(notificationRows);
      setActiveEmergency(emergencyAlert);
    }).catch((error: Error) => {
      if (!active) return;
      if (error.message.toLowerCase().includes('session') || error.message.toLowerCase().includes('sign in')) { setUser(null); navigate('/login'); }
      else showToast('Could not load your safety data', error.message);
    });
    return () => { active = false; };
  }, [user?.id, user?.mustChangePassword]);

  // Refresh the current journey and in-app alerts while this tab is open.
  // The server-side safety monitor continues when the browser is closed.
  useEffect(() => {
    if (!user || user.mustChangePassword) return;
    let active = true;
    const refreshSafetyState = async () => {
      if (document.visibilityState !== 'visible') return;
      try {
        const [currentJourney, notificationRows, contactRows] = await Promise.all([
          apiRequest<JourneyItem | null>('/journeys/current'),
          apiRequest<NotificationItem[]>('/notifications'),
          apiRequest<ContactItem[]>('/contacts'),
        ]);
        if (!active) return;
        setJourney(currentJourney);
        setNotifications(notificationRows);
        setContacts(contactRows);
      } catch {
        // A temporary refresh failure must not interrupt an active journey.
      }
    };
    const timer = window.setInterval(() => { void refreshSafetyState(); }, 20_000);
    return () => { active = false; window.clearInterval(timer); };
  }, [user?.id, user?.mustChangePassword]);

  const pageTitle = useMemo(() => {
    const found = navItems.find((item) => item.to === location.pathname);
    if (found) return found.label;
    const map: Record<string, string> = {
      '/report': 'Report an incident', '/journey': 'Safe Journey', '/trusted': 'Trusted Circle',
      '/guide': 'Guidance Assistant', '/activity': 'Activity', '/map': 'Risk map', '/admin': 'Admin overview', '/settings': 'Settings',
    };
    return map[location.pathname] || 'Your safety space';
  }, [location.pathname]);

  const handleLogin = async (email: string, password: string) => {
    setAuthBusy(true); setAuthError('');
    try {
      const result = await apiRequest<{ user: SafeVoiceUser }>('/auth/login', {
        method: 'POST', body: JSON.stringify({ email, password }),
      });
      setUser(result.user); navigate('/');
      showToast('Welcome back', 'You are signed in to your private SafeVoice space.');
    } catch (error) { setAuthError((error as Error).message); }
    finally { setAuthBusy(false); }
  };

  const handleAdminLogin = async (username: string, password: string) => {
    setAuthBusy(true); setAuthError('');
    try {
      const result = await apiRequest<{ user: SafeVoiceUser }>('/auth/admin-login', {
        method: 'POST', body: JSON.stringify({ username, password }),
      });
      if (!['admin', 'reviewer'].includes(result.user.role)) throw new Error('This account does not have administrator access.');
      setUser(result.user);
      navigate(result.user.mustChangePassword ? '/admin-password' : '/admin');
      showToast('Administrator access verified', result.user.mustChangePassword ? 'Set a new private password to continue.' : 'Welcome to the SafeVoice administration space.');
    } catch (error) { setAuthError((error as Error).message); }
    finally { setAuthBusy(false); }
  };

  const handleInitialPasswordChange = async (currentPassword: string, newPassword: string) => {
    setAuthBusy(true); setAuthError('');
    try {
      const result = await apiRequest<{ user: SafeVoiceUser }>('/auth/change-initial-password', {
        method: 'POST', body: JSON.stringify({ currentPassword, newPassword }),
      });
      setUser(result.user);
      navigate('/admin');
      showToast('Password updated', 'Your administrator account is now protected by your new password.');
    } catch (error) {
      setAuthError((error as Error).message);
      throw error;
    } finally { setAuthBusy(false); }
  };

  const handleRegister = async (fullName: string, email: string, password: string) => {
    setAuthBusy(true); setAuthError('');
    try {
      const result = await apiRequest<{ user: SafeVoiceUser }>('/auth/register', {
        method: 'POST', body: JSON.stringify({ fullName, email, password }),
      });
      setUser(result.user); navigate('/');
      showToast('Your SafeVoice space is ready', 'Your account has been securely created.');
    } catch (error) { setAuthError((error as Error).message); }
    finally { setAuthBusy(false); }
  };

  const handleLogout = async () => {
    try { await apiRequest('/auth/logout', { method: 'POST', body: JSON.stringify({}) }); } catch { /* Local sign-out still proceeds if the server is unreachable. */ }
    setUser(null); setReports([]); setContacts([]); setActivities([]); setJourney(null); setNotifications([]); setActiveEmergency(null);
    setProfileOpen(false); navigate('/');
  };

  const refreshActivity = async () => {
    try {
      const rows = await apiRequest<Array<Omit<ActivityItem, 'icon' | 'time' | 'tone'>>>('/activity');
      setActivities(rows.map((item) => ({ ...item, icon: iconForActivity(item.type), time: displayTime(item.createdAt), tone: toneForActivity(item.type) })));
    } catch (error) { showToast('Activity could not refresh', (error as Error).message); }
  };

  const addReport = async (input: CreateReportInput) => {
    const body = new FormData();
    body.append('category', input.category); body.append('description', input.description);
    body.append('areaLabel', input.area); body.append('occurredAt', input.occurredAt);
    body.append('anonymous', String(input.anonymous)); body.append('consent', String(input.consent));
    if (input.mapCell) { body.append('mapCellY', String(input.mapCell.y)); body.append('mapCellX', String(input.mapCell.x)); }
    if (input.file) body.append('evidence', input.file);
    const saved = await apiRequest<ReportItem>('/reports', { method: 'POST', body });
    setReports((current) => [saved, ...current]);
    await refreshActivity();
    try { const newNotifications = await apiRequest<NotificationItem[]>('/notifications'); setNotifications(newNotifications); } catch { /* The report is already saved; notification refresh can retry next time. */ }
    return saved;
  };

  const addContact = async (name: string, method: string, relation: string): Promise<InvitationIssue> => {
    const result = await apiRequest<{ contact: ContactItem; inviteToken: string; inviteExpiresAt: string }>('/contacts', {
      method: 'POST', body: JSON.stringify({ name, method, relation }),
    });
    setContacts((current) => [result.contact, ...current]);
    await refreshActivity();
    return { inviteToken: result.inviteToken, inviteExpiresAt: result.inviteExpiresAt };
  };

  const issueContactInvitation = async (contactId: string): Promise<InvitationIssue> => {
    return apiRequest<InvitationIssue>(`/contacts/${encodeURIComponent(contactId)}/invite`, {
      method: 'POST', body: JSON.stringify({}),
    });
  };

  const removeContact = async (id: string) => {
    if (!window.confirm('Remove this person from your Trusted Circle?')) return;
    try {
      await apiRequest<{ deleted: boolean }>(`/contacts/${encodeURIComponent(id)}`, { method: 'DELETE' });
      setContacts((current) => current.filter((contact) => contact.id !== id));
      showToast('Contact removed', 'This person is no longer in your Trusted Circle.');
      await refreshActivity();
    } catch (error) { showToast('Could not remove contact', (error as Error).message); }
  };

  const createJourney = async (destination: string, arrival: string, origin: string, contactId: string) => {
    const arrivalMinutes = arrival === '1 hour' ? 60 : Number.parseInt(arrival, 10) || 20;
    const saved = await apiRequest<JourneyItem>('/journeys', {
      method: 'POST', body: JSON.stringify({ destination, origin, arrivalMinutes, contactId: contactId || null }),
    });
    setJourney(saved); await refreshActivity();
    try { const newNotifications = await apiRequest<NotificationItem[]>('/notifications'); setNotifications(newNotifications); } catch { /* Journey is already saved. */ }
  };

  const checkInJourney = async (journeyId: string) => {
    await apiRequest(`/journeys/${encodeURIComponent(journeyId)}/check-ins`, { method: 'POST', body: JSON.stringify({}) });
    setJourney((current) => current ? { ...current, active: false, needsAttention: false, checkedIn: true, status: 'completed' } : null); await refreshActivity();
    try { const rows = await apiRequest<NotificationItem[]>('/notifications'); setNotifications(rows); } catch { /* Check-in is already saved. */ }
  };

  const endJourney = async (journeyId: string) => {
    await apiRequest(`/journeys/${encodeURIComponent(journeyId)}/cancel`, { method: 'POST', body: JSON.stringify({}) });
    setJourney(null); await refreshActivity();
  };

  const askGuide = async (message: string, language: 'en' | 'bn', history: { role: 'user' | 'model'; text: string }[]) => {
    const result = await apiRequest<{ answer: string }>('/guide/chat', { method: 'POST', body: JSON.stringify({ message, language, history, consent: true }) });
    return result.answer;
  };

  const saveEmergencyEvent = async (input: EmergencyInput): Promise<EmergencyAlert> => {
    const result = await apiRequest<EmergencyAlert>('/emergency', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    setActiveEmergency(result);
    await refreshActivity();
    try { setNotifications(await apiRequest<NotificationItem[]>('/notifications')); } catch { /* The SOS event remains saved. */ }
    return result;
  };

  const closeEmergencyEvent = async (alertId: string, outcome: 'resolve' | 'cancel') => {
    await apiRequest<EmergencyAlert>(`/emergency/${encodeURIComponent(alertId)}/${outcome}`, {
      method: 'POST', body: JSON.stringify({}),
    });
    setActiveEmergency(null);
    await refreshActivity();
    try { setNotifications(await apiRequest<NotificationItem[]>('/notifications')); } catch { /* The event is already closed. */ }
    showToast(outcome === 'resolve' ? 'You marked yourself safe' : 'SOS cancelled', outcome === 'resolve' ? 'Your safety event has been marked as resolved.' : 'The SOS event has been cancelled.');
  };

  const saveSettings = async (settings: Partial<Pick<SafeVoiceUser, 'fullName' | 'preferredLanguage' | 'privateMode' | 'safetyNotifications'>>) => {
    const result = await apiRequest<{ user: SafeVoiceUser }>('/profile', { method: 'PATCH', body: JSON.stringify(settings) });
    setUser(result.user);
  };

  const markNotificationRead = async (id: string) => {
    try {
      await apiRequest(`/notifications/${encodeURIComponent(id)}/read`, { method: 'PATCH', body: JSON.stringify({}) });
      setNotifications((current) => current.map((item) => item.id === id ? { ...item, read: true } : item));
    } catch (error) { showToast('Could not update notification', (error as Error).message); }
  };

  useEffect(() => {
    setMobileMenuOpen(false); setNotificationOpen(false); setProfileOpen(false);
  }, [location.pathname]);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') { setMobileMenuOpen(false); setNotificationOpen(false); setProfileOpen(false); } };
    const onPointer = (event: PointerEvent) => {
      if (!(event.target instanceof Element)) return;
      if (!event.target.closest('.hdr-notif')) setNotificationOpen(false);
      if (!event.target.closest('.sb-user')) setProfileOpen(false);
    };
    document.addEventListener('keydown', onKey); document.addEventListener('pointerdown', onPointer);
    return () => { document.removeEventListener('keydown', onKey); document.removeEventListener('pointerdown', onPointer); };
  }, []);
  const closeMobile = () => setMobileMenuOpen(false);
  const authPaths = ['/login', '/user-login', '/admin-login', '/admin-password'];
  const isAuthPage = authPaths.includes(location.pathname);
  const isInvitePage = location.pathname.startsWith('/invite/');
  const isPublicPath = location.pathname === '/' || isAuthPage;
  const inviteToken = isInvitePage ? location.pathname.split('/')[2] || '' : '';
  const userInitials = user ? initialsFor(user.fullName) : 'SV';

  if (!authReady) return <div className="app-boot"><div className="brand-mark"><ShieldCheck size={24}/></div><strong>SafeVoice AI</strong><span>Preparing your private safety space…</span></div>;
  if (isInvitePage) return <InvitePage token={inviteToken}/>;
  if (!user && !isPublicPath) return <Navigate to="/" replace/>;
  if (user && ['/login', '/user-login', '/admin-login'].includes(location.pathname)) return <Navigate to={user.role === 'user' ? '/' : (user.mustChangePassword ? '/admin-password' : '/admin')} replace/>;
  if (!user && location.pathname === '/admin-password') return <Navigate to="/admin-login" replace/>;
  if (user?.mustChangePassword && location.pathname !== '/admin-password') return <Navigate to="/admin-password" replace/>;
  if (user && !user.mustChangePassword && location.pathname === '/admin-password') return <Navigate to="/admin" replace/>;

  return (
    <MotionConfig reducedMotion="user">
    <div className={`app-shell ${isAuthPage ? 'auth-shell' : ''} ${!user ? 'public-shell' : ''}`}>
        {user && !user.mustChangePassword && <aside id="app-nav" className={`sb ${mobileMenuOpen ? 'sb-open' : ''}`} aria-label="Main navigation">
          <div className="sb-brand">
            <Link to="/" className="sb-logo" onClick={closeMobile} aria-label="SafeVoice AI home">
              <span className="sb-mark"><ShieldCheck size={24} strokeWidth={1.7} /></span>
              <span className="sb-wordmark">
                <span className="sb-name">SafeVoice<em>AI</em></span>
                <span className="sb-tag">Your safety space</span>
              </span>
            </Link>
            <button type="button" className="sb-close" onClick={closeMobile} aria-label="Close menu"><X size={20} /></button>
          </div>

          <div className="sb-scroll">
            <p className="sb-label">Your space</p>
            <nav className="sb-nav" aria-label="Your space">
              {navItems.map((item) => <SideLink key={item.to} to={item.to} label={item.label} icon={item.icon} end={item.to === '/'} dot={item.to === '/activity' && notifications.some((n) => !n.read)} onNavigate={closeMobile} />)}
            </nav>
            <p className="sb-label">Safety tools</p>
            <nav className="sb-nav" aria-label="Safety tools">
              {toolItems.map((item) => <SideLink key={item.to} to={item.to} label={item.label} icon={item.icon} onNavigate={closeMobile} />)}
            </nav>
            {(user.role === 'admin' || user.role === 'reviewer') && <SideLink to="/admin" label="Admin overview" icon={Building2} onNavigate={closeMobile} />}
            <div className="sb-help">
              <span className="sb-help-icon"><HeartHandshake size={20} /></span>
              <strong>You are not alone.</strong>
              <p>Support is here whenever you need it.</p>
              <button type="button" onClick={() => { navigate('/guide'); closeMobile(); }}>Explore support <ArrowUpRight size={15} /></button>
            </div>
          </div>

          <div className="sb-footer">
            <SideLink to="/settings" label="Settings" icon={Settings} onNavigate={closeMobile} />
            <div className="sb-user">
              <span className="sb-avatar">{userInitials}</span>
              <span className="sb-user-meta"><strong>{user.fullName}</strong><span>{user.role === 'user' ? 'Personal space' : user.role}</span></span>
              <button type="button" className="sb-more" onClick={() => setProfileOpen((open) => !open)} aria-label="Profile menu" aria-haspopup="menu" aria-expanded={profileOpen}><MoreHorizontal size={20} /></button>
              <AnimatePresence>
                {profileOpen && (
                  <motion.div className="profile-popover" role="menu" initial={{ opacity: 0, y: 8, scale: .97 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 6, scale: .98 }} transition={{ duration: .18 }}>
                    <button type="button" role="menuitem" onClick={() => { navigate('/settings'); setProfileOpen(false); closeMobile(); }}><Settings size={16} /> Account settings</button>
                    <button type="button" role="menuitem" onClick={handleLogout}><LogOut size={16} /> Sign out</button>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>
        </aside>}

        <AnimatePresence>
          {user && mobileMenuOpen && <motion.button type="button" className="sb-scrim" onClick={closeMobile} aria-label="Close navigation" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: .25 }} />}
        </AnimatePresence>

        <main className="app-main">
          {user && !user.mustChangePassword && <header className="hdr">
            <button type="button" className="hdr-icon hdr-menu" onClick={() => setMobileMenuOpen(true)} aria-label="Open menu" aria-controls="app-nav" aria-expanded={mobileMenuOpen}><Menu size={22} /></button>
            <div className="hdr-title">
              <span className="hdr-crumb">SafeVoice AI</span>
              <span className="hdr-slash" aria-hidden="true">/</span>
              <strong className="hdr-page" aria-current="page">{pageTitle}</strong>
            </div>
            <div className="hdr-actions">
              <div className="hdr-privacy" aria-label={user.privateMode ? 'Private space' : 'Personal space'}><LockKeyhole size={15} /><span>{user.privateMode ? 'Private space' : 'Personal space'}</span></div>
              <div className="hdr-notif">
                <button type="button" className={`hdr-icon hdr-bell ${notificationOpen ? 'is-open' : ''}`} onClick={() => { setNotificationOpen((open) => !open); setProfileOpen(false); }} aria-label={`Notifications, ${notifications.filter((item) => !item.read).length} unread`} aria-haspopup="true" aria-expanded={notificationOpen}>
                  <Bell size={21} />
                  {notifications.some((item) => !item.read) && <i className="hdr-dot" aria-hidden="true" />}
                </button>
                <AnimatePresence>
                  {notificationOpen && (
                    <motion.div className="notification-popover" initial={{ opacity: 0, y: -8, scale: .97 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -6, scale: .98 }} transition={{ duration: .2, ease: [0.22, 1, 0.36, 1] }}>
                      <div className="popover-heading"><strong>Notifications</strong><span>{notifications.filter((item) => !item.read).length} unread</span></div>
                      {notifications.length ? notifications.slice(0, 6).map((item) => <button type="button" className="notification-item" key={item.id} onClick={() => markNotificationRead(item.id)}><span className={`notification-icon ${item.read ? '' : 'rose'}`}><ShieldCheck size={18}/></span><div><strong>{item.title}</strong><p>{item.body}</p><small>{displayTime(item.createdAt)}</small></div></button>) : <div className="notification-empty">No notifications yet.</div>}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
              <button type="button" className="hdr-avatar" onClick={() => navigate('/settings')} aria-label="Open profile settings"><span>{userInitials}</span></button>
            </div>
          </header>}

        <div className={`page-content ${!user ? 'public-page-content' : ''}`}>
          <AnimatePresence mode="wait">
            <Routes location={location} key={location.pathname}>
              <RouterRoute path="/" element={user ? <HomePage userName={user.fullName} onEmergency={() => setEmergencyOpen(true)} onToast={showToast} journey={journey}/> : <LandingPage/>}/>
              <RouterRoute path="/map" element={<RiskMapPage onStartJourney={() => navigate('/journey')}/>}/>
              <RouterRoute path="/report" element={<ReportPage onSubmit={addReport} onToast={showToast}/>}/>
              <RouterRoute path="/journey" element={<JourneyPage journey={journey} contacts={contacts} onCreate={createJourney} onCheckIn={checkInJourney} onEnd={endJourney} onToast={showToast}/>}/>
              <RouterRoute path="/trusted" element={<TrustedPage contacts={contacts} onAdd={addContact} onInvite={issueContactInvitation} onRemove={removeContact} onToast={showToast}/>}/>
              <RouterRoute path="/guide" element={<GuidePage onAskGuide={askGuide} onToast={showToast} userInitials={userInitials}/>}/>
              <RouterRoute path="/activity" element={<ActivityPage activities={activities} reports={reports} contactsCount={contacts.length} notifications={notifications} onToast={showToast}/>}/>
              <RouterRoute path="/admin" element={user && (user.role === 'admin' || user.role === 'reviewer') ? <AdminPage user={user}/> : <Navigate to="/" replace/>}/>
              <RouterRoute path="/settings" element={user ? <SettingsPage user={user} onSave={saveSettings} onLogout={handleLogout} onToast={showToast}/> : <Navigate to="/login" replace/>}/>
              <RouterRoute path="/login" element={<Navigate to="/user-login" replace/>}/>
              <RouterRoute path="/user-login" element={<LoginPage onLogin={handleLogin} onRegister={handleRegister} busy={authBusy} error={authError}/>}/>
              <RouterRoute path="/admin-login" element={<AdminLoginPage onLogin={handleAdminLogin} busy={authBusy} error={authError}/>}/>
              <RouterRoute path="/admin-password" element={user && ['admin', 'reviewer'].includes(user.role) && user.mustChangePassword
                ? <AdminPasswordPage busy={authBusy} onSubmit={handleInitialPasswordChange}/>
                : <Navigate to={user ? '/admin' : '/admin-login'} replace/>}/>
              <RouterRoute path="*" element={<Navigate to={user ? (user.mustChangePassword ? '/admin-password' : '/') : '/'} replace/>}/>
            </Routes>
          </AnimatePresence>
        </div>
        {user && !user.mustChangePassword && <MobileNav />}
      </main>

      <AnimatePresence>{emergencyOpen && <EmergencyModal contacts={contacts} activeAlert={activeEmergency} onClose={() => setEmergencyOpen(false)} onConfirm={saveEmergencyEvent} onCloseAlert={closeEmergencyEvent}/>}</AnimatePresence>
      <AnimatePresence>{toast && <motion.div className="toast" initial={{ opacity: 0, y: 20, scale: .96 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 12 }}><span className="toast-check"><Check size={16}/></span><div><strong>{toast.title}</strong>{toast.body && <p>{toast.body}</p>}</div><button onClick={dismissToast} aria-label="Dismiss notification"><X size={14}/></button></motion.div>}</AnimatePresence>
    </div>
    </MotionConfig>
  );
}

function MobileNav() {
  return (
    <nav className="mnav" aria-label="Quick navigation">
      {mobileNavItems.map((item) => (
        <NavLink key={item.to} to={item.to} end={item.to === '/'} className={({ isActive }) => `mnav-item ${item.primary ? 'mnav-primary' : ''} ${isActive ? 'active' : ''}`}>
          {({ isActive }) => (
            <>
              {isActive && !item.primary && <motion.span layoutId="mnav-active" className="mnav-pill" transition={{ type: 'spring', stiffness: 440, damping: 34 }} />}
              {item.primary
                ? <span className="mnav-fab"><item.icon size={24} strokeWidth={2.1} /></span>
                : <span className="mnav-icon"><item.icon size={22} strokeWidth={isActive ? 2.1 : 1.8} /></span>}
              <span className="mnav-label">{item.label}</span>
            </>
          )}
        </NavLink>
      ))}
    </nav>
  );
}

function PageMotion({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <motion.div className={className} initial={{ opacity: 0, y: 13 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: .32, ease: [0.22, 1, 0.36, 1] }}>{children}</motion.div>;
}

function Eyebrow({ children, icon: Icon }: { children: ReactNode; icon?: IconType }) {
  return <div className="eyebrow">{Icon && <Icon size={14}/>}<span>{children}</span></div>;
}

function PageHeading({ eyebrow, title, subtitle, action }: { eyebrow: string; title: string; subtitle: string; action?: ReactNode }) {
  return <div className="page-heading"><div><Eyebrow>{eyebrow}</Eyebrow><h1>{title}</h1><p>{subtitle}</p></div>{action && <div className="heading-action">{action}</div>}</div>;
}

const rise: Variants = {
  hidden: { opacity: 0, y: 18 },
  show: (index: number = 0) => ({
    opacity: 1,
    y: 0,
    transition: {
      duration: .6,
      delay: Math.min(index, 6) * .07,
      ease: [0.22, 1, 0.36, 1] as const,
    },
  }),
};

const revealOnScroll = {
  initial: 'hidden',
  whileInView: 'show',
  viewport: { once: true, margin: '0px 0px -8% 0px' },
} as const;

const hoverLift = {
  whileHover: { y: -5 },
  whileTap: { scale: .985 },
  transition: { type: 'spring', stiffness: 380, damping: 26 },
} as const;

function HomePage({
  userName,
  onEmergency,
  onToast,
  journey,
}: {
  userName: string;
  onEmergency: () => void;
  onToast: (title: string, body?: string) => void;
  journey: JourneyItem | null;
}) {
  const navigate = useNavigate();
  const firstName = userName.trim().split(/\s+/)[0] || 'there';
  const features = [
    {
      icon: Route,
      title: 'Safe Journey',
      description: journey?.active ? `Heading to ${journey.destination}. Check in when you arrive.` : 'Plan a check-in and feel more secure on the go.',
      action: journey?.active ? 'View Journey' : 'Start Journey',
      tone: 'journey',
      onClick: () => navigate('/journey'),
    },
    {
      icon: Map,
      title: 'Risk map',
      description: 'Explore recent reports and stay aware.',
      action: 'View Map',
      tone: 'risk',
      onClick: () => navigate('/map'),
    },
    {
      icon: Users,
      title: 'Trusted Circle',
      description: 'Manage people you trust to receive alerts.',
      action: 'Manage Circle',
      tone: 'trusted',
      onClick: () => navigate('/trusted'),
    },
    {
      icon: Sparkles,
      title: 'Ask Guide',
      description: 'Get supportive guidance in বাংলা or English.',
      action: 'Ask a Question',
      tone: 'guide',
      onClick: () => navigate('/guide'),
    },
  ];

  return (
    <PageMotion className="home-page">
      <motion.section
        className="hm-hero"
        variants={rise}
        initial="hidden"
        animate="show"
        custom={0}
        aria-labelledby="home-greeting"
      >
        <div className="hm-aurora" aria-hidden="true"><span /><span /></div>
        <div className="hm-media hm-media-abstract" aria-hidden="true">
          <div className="hm-orbit hm-orbit-a" />
          <div className="hm-orbit hm-orbit-b" />
          <div className="hm-orbit hm-orbit-c" />
          <div className="hm-shield-halo">
            <span className="hm-shield-core"><ShieldCheck size={38} strokeWidth={1.75} /></span>
          </div>
          <div className="hm-land hm-land-back" />
          <div className="hm-land hm-land-mid" />
          <div className="hm-land hm-land-front" />
          <span className="hm-petal hm-petal-a" />
          <span className="hm-petal hm-petal-b" />
          <span className="hm-petal hm-petal-c" />
        </div>
        <span className="hm-spark hm-spark-a" aria-hidden="true">✦</span>
        <span className="hm-spark hm-spark-b" aria-hidden="true">✧</span>
        <div className="hm-hero-copy">
          <p className="hm-kicker"><span className="hm-kicker-dot" />Your safety space</p>
          <h1 id="home-greeting">Hello, {firstName}<span>.</span></h1>
          <p className="hm-lede">A safer, more supported you — at your own pace.</p>
          <button type="button" className="hm-cta" onClick={() => navigate('/report')}>
            <FileText size={19} />
            <span>Report incident</span>
            <ArrowRight size={19} className="hm-cta-arrow" />
          </button>
          <p className="hm-note"><ShieldCheck size={16} /> Your space. Your choices. Your pace.</p>
        </div>
      </motion.section>

      <section className="hm-grid" aria-label="Safety tools">
        {features.map((feature, index) => (
          <HomeFeatureCard key={feature.title} {...feature} index={index} />
        ))}
      </section>

      <section className="hm-quick" aria-label="Quick actions">
        <motion.button
          type="button"
          className="hm-quick-card is-report"
          onClick={() => navigate('/report')}
          variants={rise}
          custom={0}
          {...revealOnScroll}
          {...hoverLift}
        >
          <span className="hm-quick-emblem"><Shield size={28} strokeWidth={1.5} /></span>
          <span className="hm-quick-copy">
            <strong>Report Incident</strong>
            <small>Share what happened at your own pace.</small>
          </span>
          <span className="hm-quick-arrow"><ArrowRight size={19} /></span>
        </motion.button>

        <motion.button
          type="button"
          className="hm-quick-card is-activity"
          onClick={() => navigate('/activity')}
          variants={rise}
          custom={1}
          {...revealOnScroll}
          {...hoverLift}
        >
          <span className="hm-quick-icon"><FileText size={23} /></span>
          <span className="hm-quick-copy">
            <strong>Activity</strong>
            <small>Your recent reports, journeys, and updates.</small>
          </span>
          <span className="hm-quick-arrow is-soft"><ArrowRight size={19} /></span>
        </motion.button>

        <motion.div
          className="hm-quick-card is-emergency"
          variants={rise}
          custom={2}
          {...revealOnScroll}
          whileHover={{ y: -5 }}
          transition={{ type: 'spring', stiffness: 380, damping: 26 }}
        >
          <span className="hm-quick-icon is-alert"><ShieldAlert size={23} /></span>
          <span className="hm-quick-copy">
            <strong>Emergency Mode</strong>
            <small>Need urgent help? Open quietly.</small>
          </span>
          <button type="button" className="hm-quiet" onClick={onEmergency}>
            Open Quietly <ArrowUpRight size={16} />
          </button>
        </motion.div>
      </section>

      <p className="hm-privacy"><ShieldCheck size={16} /><span>Choose what you share when you report.</span></p>
    </PageMotion>
  );
}

function HomeFeatureCard({
  icon: Icon,
  title,
  description,
  action,
  tone,
  onClick,
  index,
}: {
  icon: IconType;
  title: string;
  description: string;
  action: string;
  tone: string;
  onClick: () => void;
  index: number;
}) {
  return (
    <motion.button
      type="button"
      className={`hm-card ${tone}`}
      onClick={onClick}
      variants={rise}
      custom={index}
      {...revealOnScroll}
      {...hoverLift}
    >
      <span className="hm-card-icon"><Icon size={23} strokeWidth={1.7} /></span>
      <span className="hm-card-copy">
        <strong>{title}</strong>
        <small>{description}</small>
      </span>
      <span className="hm-card-action">
        <span className="hm-card-label">{action}</span>
        <ArrowRight size={16} />
      </span>
      <span className="hm-card-art" aria-hidden="true">
        {tone === 'journey' && (
          <>
            <span className="journey-art-path" />
            <span className="journey-art-pin"><MapPin size={20} fill="currentColor" /></span>
            <span className="journey-art-dot" />
          </>
        )}
        {tone === 'risk' && (
          <svg viewBox="0 0 180 120" preserveAspectRatio="xMidYMid slice">
            <path d="M-10 28C35 5 58 54 102 31S155 8 195 26M-10 78C40 54 68 104 111 78S156 61 195 82M35 -8C47 30 43 72 61 130M125 -8C111 38 126 84 116 130" fill="none" stroke="#fffdf9" strokeWidth="10" />
            <circle cx="78" cy="46" r="22" fill="#e7c4ce" opacity=".55" />
            <circle cx="78" cy="46" r="12" fill="none" stroke="#b77889" strokeDasharray="3 3" />
            <circle cx="78" cy="46" r="3.5" fill="#9c5a70" />
            <circle cx="139" cy="87" r="19" fill="#e7c4ce" opacity=".5" />
            <circle cx="139" cy="87" r="10" fill="none" stroke="#b77889" strokeDasharray="3 3" />
            <circle cx="139" cy="87" r="3.5" fill="#9c5a70" />
          </svg>
        )}
        {tone === 'trusted' && (
          <>
            <span className="trusted-orb orb-one" />
            <span className="trusted-orb orb-two" />
            <span className="trusted-orb orb-three" />
          </>
        )}
        {tone === 'guide' && (
          <>
            <span className="guide-bubble bubble-one"><MoreHorizontal size={22} /></span>
            <span className="guide-bubble bubble-two"><MessageCircle size={22} /></span>
          </>
        )}
      </span>
    </motion.button>
  );
}

function RiskMapGraphic() {
  return <div className="map-graphic">
    <svg className="map-svg" viewBox="0 0 900 520" preserveAspectRatio="xMidYMid slice" role="img" aria-label="Illustrative area map with generalized report clusters">
      <rect width="900" height="520" fill="#e9e5d9"/>
      <path d="M0 35 L230 0 260 170 0 220Z" fill="#dce2d6"/><path d="M650 0 L900 0 900 160 730 195Z" fill="#dce2d6"/><path d="M0 380 L190 330 265 520 0 520Z" fill="#d9e1d5"/><path d="M710 360 L900 300 900 520 750 520Z" fill="#dfe4d8"/>
      <g stroke="#fdfaf7" strokeWidth="22" fill="none" strokeLinecap="round"><path d="M-50 130 C170 70 260 230 470 190 S760 70 950 125"/><path d="M-30 300 C180 230 330 350 520 320 S760 255 950 300"/><path d="M90 -30 C125 120 130 280 180 560"/><path d="M310 -30 C330 120 300 340 350 560"/><path d="M560 -30 C520 150 560 330 520 560"/><path d="M760 -30 C735 140 780 350 800 560"/></g>
      <g stroke="#d8d1c6" strokeWidth="3" fill="none" strokeDasharray="8 12"><path d="M0 245 L900 220"/><path d="M210 0 L230 520"/><path d="M640 0 L610 520"/></g>
      <g className="map-cluster cluster-one"><circle cx="285" cy="205" r="82" fill="#d9aeb9" opacity=".3"/><circle cx="285" cy="205" r="58" fill="none" stroke="#9b5c70" strokeWidth="2.5" strokeDasharray="9 9"/><circle cx="285" cy="205" r="10" fill="#8d5368" stroke="#fff" strokeWidth="5"/></g>
      <g className="map-cluster cluster-two"><circle cx="650" cy="345" r="76" fill="#d9aeb9" opacity=".28"/><circle cx="650" cy="345" r="52" fill="none" stroke="#9b5c70" strokeWidth="2.5" strokeDasharray="9 9"/><circle cx="650" cy="345" r="10" fill="#8d5368" stroke="#fff" strokeWidth="5"/></g>
      <g fill="#b8ad9f" opacity=".55"><rect x="390" y="55" width="72" height="38" rx="7"/><rect x="410" y="410" width="85" height="42" rx="7"/><rect x="35" y="285" width="65" height="42" rx="7"/><rect x="760" y="205" width="80" height="38" rx="7"/></g>
    </svg>
    <div className="map-top-label"><span className="map-pin-mini"><MapPin size={13}/></span> ILLUSTRATIVE / NO EXACT PINS</div>
    <div className="map-area-label">Generalized area</div>
    <div className="map-compass"><Navigation size={17}/></div>
  </div>;
}

function RiskMapPage({ onStartJourney }: { onStartJourney: () => void }) {
  return <PageMotion className="inner-page"><LiveRiskMap onStartJourney={onStartJourney}/></PageMotion>;
}
function ReportPage({ onSubmit, onToast }: { onSubmit: (input: CreateReportInput) => Promise<ReportItem>; onToast: (title: string, body?: string) => void }) {
  const navigate = useNavigate();
  const [category, setCategory] = useState('Street harassment');
  const [description, setDescription] = useState('');
  const [area, setArea] = useState('');
  const [mapCell, setMapCell] = useState<MapCell | null>(null);
  const [occurredAt, setOccurredAt] = useState('');
  const [anonymous, setAnonymous] = useState(true);
  const [consent, setConsent] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [createdReport, setCreatedReport] = useState<ReportItem | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const categories = ['Street harassment', 'Verbal harassment', 'Unsafe transport', 'Stalking', 'Online harassment', 'Other safety concern'];
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;

    const trimmedDescription = description.trim();
    if (!trimmedDescription) {
      setError('Please describe what happened before submitting.');
      return;
    }
    if (trimmedDescription.length < 10) {
      setError('Please enter at least 10 characters so your report can be reviewed.');
      return;
    }
    if (!consent) {
      setError('Please tick the safety acknowledgement before submitting.');
      return;
    }

    setBusy(true);
    setError('');
    try {
      const saved = await onSubmit({ category, description: trimmedDescription, area, occurredAt, anonymous, consent, file, mapCell });
      setCreatedReport(saved);
      setSubmitted(true);
      onToast('Report securely saved', 'Your report is now stored in your private SafeVoice account.');
    } catch (err) {
      setError((err as Error).message || 'Your report could not be submitted. Please try again.');
    } finally {
      setBusy(false);
    }
  };
  if (submitted) return <PageMotion className="success-page"><div className="success-orb"><CheckCircle2 size={42}/></div><Eyebrow>REPORT SUCCESSFULLY SAVED</Eyebrow><h1>Thank you for sharing.</h1><p>Your report has been saved securely. You can follow its review status from your Activity page.</p><div className="success-summary"><span>REPORT ID</span><strong>{createdReport?.id || 'Saved'}</strong><span>REPORT TYPE</span><strong>{category}</strong><span>REPORTING MODE</span><strong>{anonymous ? 'Anonymous to reviewers' : 'Identified'}</strong></div><div className="success-actions"><button className="primary-button" onClick={() => navigate('/activity')}>View activity <ArrowRight size={16}/></button><button className="outline-button" onClick={() => navigate('/')}>Back to home</button></div></PageMotion>;
  return <PageMotion className="inner-page report-page">
    <PageHeading eyebrow="SHARE WHEN YOU FEEL READY" title="Report an incident" subtitle="Your experience matters. Share only what feels comfortable." action={<div className="secure-label"><LockKeyhole size={14}/> PRIVATE & SECURE</div>}/>
    <div className="form-layout">
      <form className="form-card" onSubmit={submit}>
        <div className="form-section-heading"><span className="step-number">01</span><div><h3>What happened?</h3><p>Choose the category that best describes your experience.</p></div></div>
        <label className="field-label">Incident category <span>*</span></label>
        <div className="category-grid">{categories.map((item) => <button type="button" key={item} className={`category-option ${category === item ? 'chosen' : ''}`} onClick={() => setCategory(item)}>{category === item && <Check size={14}/>}<span>{item}</span></button>)}</div>
        <label className="field-label" htmlFor="incident-description">Tell us what happened <span>*</span></label>
        <textarea id="incident-description" className="text-area" rows={5} value={description} onChange={(e) => { setDescription(e.target.value); if (error) setError(''); }} placeholder="You can describe what happened in your own words. Please avoid including identifying details if you prefer to stay anonymous." minLength={10} maxLength={4000}/>
        <div className="field-hint">You can keep this brief. There is no pressure to share more than you want.</div>
        <div className="form-divider"/>
        <div className="form-section-heading"><span className="step-number">02</span><div><h3>Where and when?</h3><p>General information helps us understand area-level patterns.</p></div></div>
        <div className="two-fields"><div><label className="field-label" htmlFor="incident-area">General area</label><div className="input-with-icon"><MapPin size={17}/><input id="incident-area" value={area} onChange={(e) => setArea(e.target.value)} placeholder="e.g. North Market area" maxLength={120}/></div></div><div><label className="field-label" htmlFor="incident-date">Approximate date</label><div className="input-with-icon"><CalendarDays size={17}/><input id="incident-date" type="date" value={occurredAt} onChange={(e) => setOccurredAt(e.target.value)}/></div></div></div>
        <IncidentAreaPicker value={mapCell} onChange={setMapCell}/>
        <label className="field-label">Optional supporting file</label>
        <label className="upload-zone"><UploadCloud size={22}/><strong>{file?.name || 'Add a photo or document'}</strong><span>JPG, PNG, WEBP or PDF · up to 8 MB each</span><input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" onChange={(e) => setFile(e.target.files?.[0] || null)}/></label>
        <div className="form-divider"/>
        <div className="form-section-heading"><span className="step-number">03</span><div><h3>Your privacy</h3><p>You choose how your report is shared with reviewers.</p></div></div>
        <div className="privacy-choice"><div className="privacy-choice-icon"><EyeOff size={19}/></div><div className="privacy-choice-copy"><strong>Submit anonymously</strong><p>Your name is hidden from report reviewers. Avoid adding identifying details in your description, too.</p></div><button type="button" className={`toggle ${anonymous ? 'on' : ''}`} onClick={() => setAnonymous(!anonymous)} aria-label="Toggle anonymous reporting"><span/></button></div>
        <label className="consent-check"><input type="checkbox" checked={consent} onChange={(e) => { setConsent(e.target.checked); if (error) setError(''); }}/><span>I understand that this report is for community safety awareness and does not replace emergency services.</span></label>
        {error && <div className="form-error" role="alert">{error}</div>}
        <button className="primary-button submit-report" type="submit" disabled={busy}>{busy ? 'Saving securely…' : 'Review and submit'} {!busy && <ArrowRight size={17}/>}</button>
        <div className="form-footnote"><LockKeyhole size={13}/> Reports are stored privately. Anonymous reports hide your account name from reviewers. Attachments are private.</div>
      </form>
      <aside className="report-aside"><div className="aside-quote"><span className="quote-mark">“</span><h3>You deserve to feel heard, respected, and safe.</h3><p>Share at your own pace. You can leave out any detail that does not feel comfortable.</p><div className="quote-flower">✳</div></div><div className="aside-info"><ShieldCheck size={19}/><div><strong>Your privacy matters</strong><p>Exact report locations will not appear on the public risk map.</p></div></div><div className="aside-info"><LifeBuoy size={19}/><div><strong>Need immediate help?</strong><p>Use Emergency Mode or call your local emergency number.</p></div></div></aside>
    </div>
  </PageMotion>;
}
function InvitePage({ token }: { token: string }) {
  type InviteInfo = {
    inviterName: string;
    invitedName: string;
    relationship: string;
    status: 'pending' | 'accepted' | 'declined';
    expiresAt: string | null;
    acceptedAt: string | null;
  };
  const [invite, setInvite] = useState<InviteInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [accepted, setAccepted] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    apiRequest<InviteInfo>(`/invitations/${encodeURIComponent(token)}`)
      .then((data) => { if (active) { setInvite(data); setAccepted(data.status === 'accepted'); setError(''); } })
      .catch((err) => { if (active) setError((err as Error).message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [token]);

  const acceptInvite = async () => {
    if (busy || !token) return;
    setBusy(true);
    setError('');
    try {
      await apiRequest(`/invitations/${encodeURIComponent(token)}/accept`, {
        method: 'POST',
        body: JSON.stringify({}),
      });
      setAccepted(true);
      setInvite((current) => current ? { ...current, status: 'accepted', acceptedAt: new Date().toISOString() } : current);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return <main className="sv-invite-page">
    <section className="sv-invite-card">
      <div className="sv-invite-brand"><span><ShieldCheck size={24}/></span><strong>SafeVoice <em>AI</em></strong></div>
      <div className="sv-invite-kicker">TRUSTED CIRCLE INVITATION</div>
      <h1>{accepted ? 'Invitation accepted' : 'You’re invited to a Trusted Circle'}</h1>
      {loading ? <div className="sv-invite-loading"><span/> Checking your invitation…</div> : error && !invite ? <div className="sv-invite-error" role="alert">{error}</div> : invite ? <>
        <p className="sv-invite-intro"><strong>{invite.inviterName}</strong> invited you to be included in their SafeVoice Trusted Circle.</p>
        <div className="sv-invite-details">
          <span className="sv-invite-avatar">{initialsFor(invite.inviterName)}</span>
          <div><strong>{invite.inviterName}</strong><small>Invited you as: {invite.relationship}</small></div>
          <span className={`sv-invite-state ${accepted ? 'is-accepted' : ''}`}>{accepted ? 'Accepted' : 'Pending'}</span>
        </div>
        {accepted ? <div className="sv-invite-success"><CheckCircle2 size={20}/><span>This invitation has been accepted. The person who invited you can now see the acceptance in their SafeVoice account.</span></div> : <>
          <p className="sv-invite-copy">Accepting adds this invitation to the sender’s Trusted Circle. This link does not share your location, incident reports, or private activity.</p>
          <button type="button" className="primary-button full-button" onClick={acceptInvite} disabled={busy}>{busy ? 'Accepting…' : 'Accept invitation'} <ArrowRight size={17}/></button>
          <p className="sv-invite-warning">This is a private link: anyone who has it can accept. Acceptance does not independently verify an email address or phone number.</p>
        </>}
      </> : null}
      {error && invite && <div className="sv-invite-error" role="alert">{error}</div>}
      <Link to="/" className="sv-invite-back">Back to SafeVoice AI <ArrowRight size={15}/></Link>
    </section>
  </main>;
}

function JourneyPage({ journey, contacts, onCreate, onCheckIn, onEnd, onToast }: { journey: JourneyItem | null; contacts: ContactItem[]; onCreate: (destination: string, arrival: string, origin: string, contactId: string) => Promise<void>; onCheckIn: (journeyId: string) => Promise<void>; onEnd: (journeyId: string) => Promise<void>; onToast: (title: string, body?: string) => void }) {
  const [origin, setOrigin] = useState('');
  const [destination, setDestination] = useState('Home');
  const [arrival, setArrival] = useState('20 minutes');
  const [contactId, setContactId] = useState('');
  const [started, setStarted] = useState(Boolean(journey?.active));
  const [checkedIn, setCheckedIn] = useState(Boolean(journey?.checkedIn));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  // SAFEVOICE_TRUSTED_JOURNEY_CONTACTS_V2
  // Pending contacts may be attached to a private journey plan. Declined contacts remain excluded.
  const selectableContacts = contacts.filter((contact) => {
    const consent = String(contact.consentStatus || contact.status || '').toLowerCase();
    return consent === 'accepted' || consent === 'pending';
  });
  const selectedContact = selectableContacts.find((contact) => contact.id === contactId);
  const needsAttention = Boolean(journey?.needsAttention);

  useEffect(() => {
    if (journey?.active) {
      setStarted(true);
      setDestination(journey.destination);
      setOrigin(journey.origin || 'Current location');
      setArrival(journey.arrival);
      setContactId(journey.contactId || '');
      setCheckedIn(false);
    } else if (journey?.checkedIn) {
      setStarted(true);
      setCheckedIn(true);
    } else if (!journey) {
      setStarted(false);
      setCheckedIn(false);
    }
  }, [journey?.id, journey?.status]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await onCreate(destination, arrival, origin, contactId);
      setStarted(true);
      setCheckedIn(false);
      onToast('Safe Journey started', 'Your plan is saved. Check in yourself when you arrive, or share the plan manually.');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const checkIn = async () => {
    if (!journey?.id || busy) return;
    setBusy(true);
    setError('');
    try {
      await onCheckIn(journey.id);
      setCheckedIn(true);
      onToast('You checked in safely', 'Your journey has been marked as completed.');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const end = async () => {
    if (!journey?.id || busy) {
      setStarted(false);
      return;
    }
    setBusy(true);
    setError('');
    try {
      await onEnd(journey.id);
      setStarted(false);
      onToast('Journey ended', 'Your active journey has been closed.');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const sharePlan = () => {
    const due = journey?.expectedArrivalAt ? new Date(journey.expectedArrivalAt).toLocaleString() : `in ${arrival}`;
    const message = `I'm using SafeVoice AI for a journey check-in. Destination: ${journey?.destination || destination}. Planned check-in: ${due}. I'll message you when I arrive.`;
    if (navigator.share) {
      void navigator.share({ title: 'SafeVoice journey plan', text: message }).catch(() => {
        onToast('Share was cancelled', 'You can try sharing the journey plan again.');
      });
      return;
    }
    window.open(`https://wa.me/?text=${encodeURIComponent(message)}`, '_blank', 'noopener,noreferrer');
  };

  return <PageMotion className="inner-page">
    <PageHeading
      eyebrow="PLAN WITH PEACE OF MIND"
      title="Safe Journey"
      subtitle="Keep a simple check-in plan and share it when you choose."
      action={<span className={`soft-status ${needsAttention ? 'journey-due-status' : ''}`}><span/>{needsAttention ? 'CHECK-IN OVERDUE' : 'PRIVATE CHECK-IN'}</span>}
    />
    <div className="journey-layout">
      <div className="journey-main-card">
        <div className="journey-card-top">
          <div>
            <Eyebrow icon={Route}>YOUR JOURNEY PLAN</Eyebrow>
            <h2>{started ? (checkedIn ? 'You arrived safely' : needsAttention ? 'Your check-in is overdue' : 'Your journey is underway') : 'Where are you heading?'}</h2>
            <p>{started ? (needsAttention ? 'If you are safe, check in now. This reminder has not contacted anyone.' : 'Your check-in plan is saved in your private activity.') : 'A simple check-in can help you keep track of your journey.'}</p>
          </div>
          <div className="journey-art-icon"><Navigation size={28}/></div>
        </div>

        {started ? <div className="active-journey">
          <div className="journey-route-line"><div className="route-point start-point"/><div className="route-line"/><div className="route-point end-point"/></div>
          <div className="route-details">
            <div><span>DESTINATION</span><strong>{journey?.destination || destination}</strong></div>
            <div><span>CHECK-IN WINDOW</span><strong>{journey?.arrival || arrival}</strong></div>
            <div><span>TRUSTED CONTACT</span><strong>{journey?.contactName || selectedContact?.name || 'Not selected'}</strong></div>
          </div>
          <div className={`checkin-banner ${needsAttention ? 'is-overdue' : ''}`}>
            <div className="checkin-icon">{needsAttention ? <AlertTriangle size={18}/> : <Clock3 size={18}/>}</div>
            <div>
              <strong>{checkedIn ? 'Check-in completed' : needsAttention ? 'Your check-in time has passed' : 'Remember to check in'}</strong>
              <p>{checkedIn ? 'Your arrival has been marked as completed.' : needsAttention ? 'If you are safe, check in now. No trusted contact has been notified.' : 'Tap below when you reach your destination.'}</p>
            </div>
            <span className={`journey-live-pill ${checkedIn ? 'done' : needsAttention ? 'overdue' : ''}`}>{checkedIn ? 'DONE' : needsAttention ? 'DUE' : 'ACTIVE'}</span>
          </div>
          {error && <div className="form-error">{error}</div>}
          {!checkedIn && <button className="primary-button full-button" onClick={checkIn} disabled={busy}>
            {busy ? 'Saving check-in…' : needsAttention ? "I'm safe — check in now" : 'I have arrived safely'} <CheckCircle2 size={17}/>
          </button>}
          {!checkedIn && <button type="button" className="outline-button full-button journey-share-button" onClick={sharePlan}><Share2 size={17}/> Share journey plan</button>}
          {!checkedIn && <button className="text-link cancel-journey" onClick={end} disabled={busy}>End journey</button>}
          {checkedIn && <button className="text-link cancel-journey" onClick={() => { setStarted(false); setCheckedIn(false); }}>Plan another journey</button>}
        </div> : <form onSubmit={submit} className="journey-form">
          <label className="field-label" htmlFor="journey-origin">Starting point (optional)</label>
          <div className="input-with-icon"><MapPin size={17}/><input id="journey-origin" value={origin} onChange={(e) => setOrigin(e.target.value)} placeholder="Enter a general starting point" maxLength={160}/></div>
          <label className="field-label" htmlFor="journey-destination">Destination</label>
          <div className="input-with-icon"><MapPin size={17}/><input id="journey-destination" value={destination} onChange={(e) => setDestination(e.target.value)} required maxLength={160}/></div>
          <div className="two-fields">
            <div><label className="field-label" htmlFor="journey-time">Expected check-in</label><select id="journey-time" value={arrival} onChange={(e) => setArrival(e.target.value)}><option>10 minutes</option><option>20 minutes</option><option>30 minutes</option><option>45 minutes</option><option>1 hour</option></select></div>
            <div><label className="field-label" htmlFor="journey-contact">Trusted contact</label><select id="journey-contact" value={contactId} onChange={(e) => setContactId(e.target.value)}><option value="">Choose later</option>{selectableContacts.map((contact) => { const pending = String(contact.consentStatus || contact.status || '').toLowerCase() === 'pending'; return <option key={contact.id} value={contact.id}>{contact.name}{pending ? ' · Invitation pending' : ''}</option>; })}</select></div>
          </div>
          {!selectableContacts.length && <div className="field-hint">Add someone to your Trusted Circle first. You can also save a private journey without a contact.</div>}
          {selectableContacts.some((contact) => String(contact.consentStatus || contact.status || '').toLowerCase() === 'pending') && <div className="field-hint">Pending contacts can be attached to your journey plan, but they are not notified automatically. Share the plan yourself. Contacts who declined an invitation cannot be selected.</div>}
          <div className="journey-privacy"><ShieldCheck size={16}/><span>SafeVoice checks overdue times and shows an in-app reminder. It does not track your GPS or send automatic SMS, WhatsApp, or phone alerts.</span></div>
          {error && <div className="form-error">{error}</div>}
          <button type="submit" className="primary-button full-button" disabled={busy}>{busy ? 'Saving journey…' : 'Start Safe Journey'} {!busy && <ArrowRight size={17}/>}</button>
        </form>}
      </div>
      <aside className="journey-side">
        <div className="journey-map-preview"><RiskMapGraphic/><div className="map-preview-overlay"><span><MapPin size={14}/> ROUTE PREVIEW</span><strong>Plan your next step</strong><p>Live route tracking is not enabled in this version.</p></div></div>
        <div className="journey-tips"><Eyebrow icon={Sparkles}>A FEW HELPFUL TIPS</Eyebrow><ul><li>Keep your phone charged.</li><li>Choose someone you trust.</li><li>Check in when you arrive.</li></ul></div>
      </aside>
    </div>
  </PageMotion>;
}

function TrustedPage({ contacts, onAdd, onInvite, onRemove, onToast }: {
  contacts: ContactItem[];
  onAdd: (name: string, method: string, relation: string) => Promise<InvitationIssue>;
  onInvite: (contactId: string) => Promise<InvitationIssue>;
  onRemove: (id: string) => void;
  onToast: (title: string, body?: string) => void;
}) {
  const [modal, setModal] = useState(false);
  const [name, setName] = useState('');
  const [method, setMethod] = useState('');
  const [relation, setRelation] = useState('Friend');
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [inviteLink, setInviteLink] = useState('');
  const [inviteName, setInviteName] = useState('');
  const [inviteExpiresAt, setInviteExpiresAt] = useState('');

  const filtered = contacts.filter((contact) => `${contact.name} ${contact.relation} ${contact.method}`.toLowerCase().includes(query.toLowerCase()));
  const showInvite = (contactName: string, invitation: InvitationIssue) => {
    setInviteName(contactName);
    setInviteLink(`${window.location.origin}/invite/${invitation.inviteToken}`);
    setInviteExpiresAt(invitation.inviteExpiresAt);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const invitation = await onAdd(name, method, relation);
      showInvite(name, invitation);
      setName('');
      setMethod('');
      setRelation('Friend');
      setModal(false);
      onToast('Contact saved', 'A private invitation link is ready for you to share.');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const shareAgain = async (contact: ContactItem) => {
    if (busy) return;
    setBusy(true);
    try {
      const invitation = await onInvite(contact.id);
      showInvite(contact.name, invitation);
    } catch (err) {
      onToast('Could not create invitation', (err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const copyInvite = async () => {
    try {
      await navigator.clipboard.writeText(inviteLink);
      onToast('Invitation link copied', 'Send it privately to the person you added.');
    } catch {
      onToast('Copy was unavailable', 'Select the invitation link and copy it manually.');
    }
  };

  const whatsappText = `Hi ${inviteName}, I added you to my SafeVoice Trusted Circle. Please review and accept this private invitation: ${inviteLink}`;
  const whatsappUrl = `https://wa.me/?text=${encodeURIComponent(whatsappText)}`;
  const localOnlyInvite = ['localhost', '127.0.0.1'].includes(window.location.hostname);

  return <PageMotion className="inner-page trusted-page">
    <PageHeading eyebrow="PEOPLE YOU TRUST" title="Trusted Circle" subtitle="Choose who can be included in your personal check-in plans." action={<button className="primary-button" onClick={() => { setError(''); setModal(true); }}><Plus size={17}/> Add contact</button>}/>
    <div className="trusted-summary">
      <div className="trusted-summary-icon"><Users size={23}/></div>
      <div><strong>Your circle, your choice.</strong><p>Saved contacts, including pending invitations, can be attached to your private journey plan. Pending contacts are not notified automatically. Only accepted contacts can be selected for Emergency SOS.</p></div>
      <div className="trusted-count"><strong>{contacts.length}</strong><span>CONTACTS</span></div>
    </div>
    <div className="list-toolbar">
      <div><h2>Your trusted people</h2><span>{contacts.length} contacts in your circle</span></div>
      <div className="search-field"><Search size={16}/><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search contacts"/></div>
    </div>
    <div className="contact-list">
      {filtered.map((contact) => <div className="contact-card" key={contact.id}>
        <div className={`contact-avatar ${contact.color}`}>{contact.initials}</div>
        <div className="contact-info"><strong>{contact.name}</strong><span>{contact.relation}</span><small>{contact.method}</small></div>
        <span className={`verification-status ${contact.status === 'Accepted' ? 'accepted' : contact.status === 'Declined' ? 'declined' : 'pending'}`}><i/>{contact.status}</span>
        <div className="contact-actions">
          {contact.status === 'Pending' && <button type="button" className="contact-invite-button" onClick={() => void shareAgain(contact)} disabled={busy}>Share invite</button>}
          <button className="more-button" onClick={() => onRemove(contact.id)} aria-label={`Remove ${contact.name}`} title="Remove contact"><MoreHorizontal size={20}/></button>
        </div>
      </div>)}
      {!filtered.length && <div className="trusted-empty"><div className="trusted-empty-icon"><Users size={22}/></div><strong>{contacts.length ? 'No matching contacts' : 'Your circle starts here'}</strong><p>{contacts.length ? 'Try another name, relationship or contact detail.' : 'Add someone you trust. Their details will be stored privately in your account.'}</p>{!contacts.length && <button className="outline-button" onClick={() => setModal(true)}><Plus size={15}/> Add your first contact</button>}</div>}
    </div>
    <div className="trusted-bottom-grid">
      <div className="trusted-note-card"><ShieldCheck size={20}/><div><strong>Privacy comes first</strong><p>Invited people do not see your reports or private activity. You can remove a contact at any time.</p></div></div>
      <div className="trusted-note-card"><Bell size={20}/><div><strong>Sharing stays in your hands</strong><p>SafeVoice creates a link; you share it yourself. Link acceptance does not independently verify an email address or phone number.</p></div></div>
    </div>
    <AnimatePresence>
      {modal && <Modal title="Add a trusted contact" subtitle="Save the details of someone you feel comfortable relying on." onClose={() => setModal(false)}>
        <form className="modal-form" onSubmit={submit}>
          <label className="field-label" htmlFor="contact-name">Full name</label>
          <input id="contact-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Samira Ahmed" required maxLength={80}/>
          <label className="field-label" htmlFor="contact-method">Email or phone number</label>
          <input id="contact-method" value={method} onChange={(e) => setMethod(e.target.value)} placeholder="Enter email or phone" required maxLength={120}/>
          <label className="field-label" htmlFor="contact-relation">Relationship</label>
          <select id="contact-relation" value={relation} onChange={(e) => setRelation(e.target.value)}><option>Friend</option><option>Family</option><option>Partner</option><option>Colleague</option><option>Other</option></select>
          {error && <div className="form-error">{error}</div>}
          <div className="modal-actions"><button type="button" className="outline-button" onClick={() => setModal(false)}>Cancel</button><button className="primary-button" type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save & create invite'} <ArrowRight size={15}/></button></div>
          <p className="modal-footnote">No email or SMS is sent automatically. You will receive a private link to share yourself.</p>
        </form>
      </Modal>}
      {Boolean(inviteLink) && <Modal title="Invitation link ready" subtitle={`Share this link privately with ${inviteName}.`} onClose={() => setInviteLink('')}>
        <div className="trusted-invite-dialog">
          <div className="trusted-invite-link"><span>{inviteLink}</span><button type="button" onClick={copyInvite} aria-label="Copy invitation link"><Copy size={17}/></button></div>
          <p className="trusted-invite-expiry">Expires {inviteExpiresAt ? new Date(inviteExpiresAt).toLocaleString() : 'in 7 days'}.</p>
          <a className="primary-button trusted-whatsapp-button" href={whatsappUrl} target="_blank" rel="noreferrer"><MessageCircle size={17}/> Share via WhatsApp</a>
          <p className="trusted-invite-note">Anyone with this link can accept it, so only send it to the intended person. Acceptance does not verify their email or phone number. No one is notified until you share the link yourself.</p>
          {localOnlyInvite && <p className="trusted-invite-local-warning">This link uses localhost and will open only on this computer. To share it with another device, open SafeVoice through a reachable network address or a deployed website, then create a fresh invite link.</p>}
          <button type="button" className="outline-button full-button" onClick={() => setInviteLink('')}>Done</button>
        </div>
      </Modal>}
    </AnimatePresence>
  </PageMotion>;
}

function GuidePage({ onAskGuide, onToast, userInitials }: { onAskGuide: (message: string, language: 'en' | 'bn', history: { role: 'user' | 'model'; text: string }[]) => Promise<string>; onToast: (title: string, body?: string) => void; userInitials: string }) {
  type GuideMessage = { id: number; from: 'guide' | 'user'; text: string };
  const [language, setLanguage] = useState<'en' | 'bn'>('en');
  const [input, setInput] = useState('');
  const [messages, setMessages] = useState<GuideMessage[]>([]);
  type VoiceResult = { isFinal: boolean; 0: { transcript: string } };
  type VoiceRecognition = {
    lang: string; interimResults: boolean; continuous: boolean;
    onstart: (() => void) | null; onend: (() => void) | null;
    onerror: ((event: { error: string }) => void) | null;
    onresult: ((event: { results: ArrayLike<VoiceResult> }) => void) | null;
    start: () => void; stop: () => void; abort: () => void;
  };
  const voiceWindow = window as Window & { SpeechRecognition?: new () => VoiceRecognition; webkitSpeechRecognition?: new () => VoiceRecognition };
  const VoiceConstructor = voiceWindow.SpeechRecognition || voiceWindow.webkitSpeechRecognition;
  const recognitionRef = useRef<VoiceRecognition | null>(null);
  const [isListening, setIsListening] = useState(false);
  const [copiedId, setCopiedId] = useState<number | null>(null);
  const copyTimer = useRef<number | null>(null);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      const recognition = recognitionRef.current;
      recognitionRef.current = null;
      if (recognition) { recognition.onstart = recognition.onend = null; recognition.onerror = recognition.onresult = null; recognition.abort(); }
      if (copyTimer.current !== null) window.clearTimeout(copyTimer.current);
    };
  }, []);
  const stopVoice = () => {
    const recognition = recognitionRef.current;
    if (recognition) { try { recognition.stop(); } catch { recognitionRef.current = null; setIsListening(false); } }
  };
  const toggleVoice = () => {
    if (recognitionRef.current) { stopVoice(); return; }
    if (isTyping || !VoiceConstructor) return;
    const recognition = new VoiceConstructor();
    const prefix = input.trim();
    recognition.lang = language === 'bn' ? 'bn-BD' : 'en-US';
    recognition.interimResults = true;
    recognition.continuous = false;
    recognitionRef.current = recognition;
    setIsListening(true);
    recognition.onstart = () => { if (mounted.current && recognitionRef.current === recognition) setIsListening(true); };
    recognition.onresult = (event) => {
      if (!mounted.current || recognitionRef.current !== recognition) return;
      const spoken = Array.from(event.results).map(result => result[0].transcript).join(' ').trim();
      setInput([prefix, spoken].filter(Boolean).join(' ').slice(0, 2500));
    };
    const finish = () => {
      if (recognitionRef.current !== recognition) return;
      recognitionRef.current = null;
      if (mounted.current) setIsListening(false);
    };
    recognition.onend = finish;
    recognition.onerror = (event) => {
      finish();
      if (mounted.current && event.error !== 'aborted') onToast(language === 'bn' ? 'ভয়েস ইনপুট পাওয়া যায়নি' : 'Voice input unavailable', language === 'bn' ? 'মাইক্রোফোন অনুমতি ও সংযোগ পরীক্ষা করুন অথবা লিখে পাঠান।' : 'Check microphone permission and connection, or type your message.');
    };
    try { recognition.start(); } catch { finish(); onToast('Voice input unavailable', 'Please check your microphone or type your message.'); }
  };
  const copyReply = async (id: number, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      if (!mounted.current) return;
      setCopiedId(id);
      if (copyTimer.current !== null) window.clearTimeout(copyTimer.current);
      copyTimer.current = window.setTimeout(() => setCopiedId(null), 1800);
    } catch { if (mounted.current) onToast(language === 'bn' ? 'কপি করা যায়নি' : 'Could not copy', language === 'bn' ? 'লেখা নির্বাচন করে কপি করুন।' : 'Select the answer and copy it manually.'); }
  };
  const guideContext = useRef<{ role: 'user' | 'model'; text: string }[]>([]);
  const pendingGuide = useRef(false);
  const [streaming, setStreaming] = useState<{ id: number; text: string } | null>(null);
  const [isTyping, setIsTyping] = useState(false);
  const [testingGemini, setTestingGemini] = useState(false);
  const streamIndex = useRef(0);
  const threadRef = useRef<HTMLDivElement | null>(null);
  const prompts = language === 'en'
    ? ['How does anonymous reporting work?', 'How can I plan a safer journey?', 'I need someone to talk to']
    : ['বেনামে রিপোর্ট কীভাবে করব?', 'নিরাপদ যাত্রা কীভাবে পরিকল্পনা করব?', 'আমার কারও সঙ্গে কথা বলা দরকার'];

  useEffect(() => {
    if (!streaming) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setMessages((current) => current.map((message) => message.id === streaming.id ? { ...message, text: streaming.text } : message));
      setStreaming(null);
      setIsTyping(false);
      pendingGuide.current = false;
      return;
    }
    streamIndex.current = 0;
    const startedAt = Date.now();
    const timer = window.setInterval(() => {
      if (Date.now() - startedAt < 160) return;
      streamIndex.current = Math.min(streaming.text.length, streamIndex.current + Math.max(3, Math.ceil(streaming.text.length / 180)));
      const partialText = streaming.text.slice(0, streamIndex.current);
      setMessages((current) => current.map((message) => message.id === streaming.id ? { ...message, text: partialText } : message));
      if (streamIndex.current >= streaming.text.length) {
        window.clearInterval(timer);
        setStreaming(null);
        setIsTyping(false);
        pendingGuide.current = false;
      }
    }, 22);
    return () => window.clearInterval(timer);
  }, [streaming]);

  useEffect(() => {
    if (threadRef.current) threadRef.current.scrollTop = threadRef.current.scrollHeight;
  }, [messages]);

  const send = async (rawText: string) => {
    const text = rawText.trim();
    if (text.length < 2 || text.length > 2500 || pendingGuide.current || recognitionRef.current) return;
    pendingGuide.current = true;
    const messageId = Date.now();
    const responseId = messageId + 1;
    setMessages((current) => [...current, { id: messageId, from: 'user', text }, { id: responseId, from: 'guide', text: '' }]);
    setInput('');
    setIsTyping(true);
    try {
      const response = await onAskGuide(text, language, guideContext.current);
      guideContext.current = [...guideContext.current, { role: 'user' as const, text }, { role: 'model' as const, text: response.slice(0, 4000) }].slice(-8);
      setStreaming({ id: responseId, text: response });
    } catch (error) {
      setMessages((current) => current.filter((message) => message.id !== responseId && message.id !== messageId));
      setInput(text);
      setIsTyping(false);
      pendingGuide.current = false;
      onToast(language === 'bn' ? 'উত্তর পাওয়া যায়নি' : 'Could not get an answer', (error as Error).message);
    }
  };

  const testGeminiConnection = async () => {
    if (testingGemini || isTyping) return;
    setTestingGemini(true);
    try {
      const result = await apiRequest<{ answer: string; model?: string; fallbackUsed?: boolean }>('/guide/chat', {
        method: 'POST',
        body: JSON.stringify({ message: 'Reply with only the word READY.', language: 'en', history: [], consent: true }),
      });
      const modelLabel = result.model ? ` using ${result.model}` : '';
      onToast(
        language === 'bn' ? 'Gemini সংযোগ সফল' : 'Gemini connection successful',
        result.fallbackUsed
          ? (language === 'bn' ? `Fallback model${modelLabel} দিয়ে উত্তর এসেছে।` : `The fallback model responded${modelLabel}.`)
          : (language === 'bn' ? `AI সংযোগ কাজ করছে${modelLabel}।` : `The AI service responded successfully${modelLabel}.`),
      );
    } catch (error) {
      onToast(language === 'bn' ? 'Gemini সংযোগ ব্যর্থ' : 'Gemini connection failed', (error as Error).message);
    } finally {
      setTestingGemini(false);
    }
  };
  const startNewConversation = () => {
    if (isTyping) return;
    setMessages([]);
    guideContext.current = [];
    setCopiedId(null);
    setInput('');
  };

  return <PageMotion className="inner-page guide-page-v2">
    <PageHeading
      eyebrow="A PRIVATE PLACE TO ASK"
      title="Guidance Assistant"
      subtitle="A calm space to understand your options and choose a next step."
      action={<div className="guide-heading-actions"><button type="button" className="outline-button guide-test-connection" disabled={testingGemini || isTyping || isListening} onClick={() => void testGeminiConnection()} title="Sends a short synthetic test message to Gemini; it does not include your chat history.">{testingGemini ? (language === 'bn' ? 'পরীক্ষা হচ্ছে…' : 'Testing AI…') : (language === 'bn' ? 'AI পরীক্ষা' : 'Test AI connection')} <Activity size={15}/></button><button className="language-toggle guide-language-toggle" disabled={isListening || isTyping || testingGemini} onClick={() => setLanguage(language === 'en' ? 'bn' : 'en')}><Globe2 size={16}/>{language === 'en' ? 'বাংলা' : 'English'}</button></div>}
    />

    <div className="guide-layout guide-layout-v2">
      <section className="guide-workspace">
        <div className="guide-intro-panel">
          <div className="guide-intro-mark"><Sparkles size={25}/><span className="guide-mark-orbit"/></div>
          <div className="guide-intro-copy">
            <span className="guide-intro-kicker">SAFEVOICE GUIDE</span>
            <h2>{language === 'bn' ? 'একটি করে ধাপ, আপনার নিজের গতিতে।' : 'One step at a time, at your pace.'}</h2>
            <p>{language === 'bn' ? 'আপনার বিকল্পগুলো বুঝতে এবং পরবর্তী পদক্ষেপ খুঁজে পেতে আমি সাহায্য করতে পারি।' : 'A supportive place to explore your options, without pressure or judgement.'}</p>
          </div>
          <div className="guide-mode-pill"><i/><span>{language === 'bn' ? 'AI সহায়তা' : 'AI GUIDE'}</span><small>{language === 'bn' ? 'সার্ভার-সাইড AI' : 'Server-side AI'}</small></div>
          <span className="guide-intro-decoration guide-decoration-one"/><span className="guide-intro-decoration guide-decoration-two"/>
        </div>

        <div className="guide-chat-card">
          <div className="guide-chat-header">
            <div className="guide-chat-heading">
              <span className="guide-chat-heading-icon"><MessageCircle size={18}/></span>
              <div><strong>{language === 'bn' ? 'আপনার কথোপকথন' : 'Your conversation'}</strong><details className="sv-guide-about"><summary>SafeVoice AI</summary><div className="sv-guide-about-content"><p>{language === 'bn' ? 'পাঠালে আপনার বার্তা ও সাম্প্রতিক চ্যাট Google Gemini-তে যায়। SafeVoice ডেটাবেসে চ্যাট জমা হয় না। ব্যক্তিগত তথ্য এড়িয়ে চলুন। ভয়েস ব্রাউজারের speech service দিয়ে প্রক্রিয়া হতে পারে। AI ভুল করতে পারে এবং জরুরি, আইনি বা চিকিৎসা সহায়তার বিকল্প নয়।' : 'Sending shares your message and recent chat with Google Gemini. SafeVoice does not store this chat in its database. Avoid identifying details. Voice input may use your browser’s speech service. AI can make mistakes and is not a substitute for emergency, legal or medical help.'}</p><a href="https://ai.google.dev/gemini-api/terms" target="_blank" rel="noreferrer">{language === 'bn' ? 'তথ্য ব্যবহারের নিয়ম' : 'Data terms'}</a></div></details></div>
            </div>
            <button type="button" className="guide-new-chat" onClick={startNewConversation} disabled={(messages.length === 0 && !input) || isTyping || isListening}><X size={14}/><span>{language === 'bn' ? 'নতুন শুরু' : 'New chat'}</span></button>
          </div>

          {messages.length === 0 ? <div className="guide-starter-state">
            <div className="guide-starter-art"><span className="starter-ring ring-a"/><span className="starter-ring ring-b"/><span className="starter-center"><Sparkles size={25}/></span><span className="starter-star star-a">✦</span><span className="starter-star star-b">✧</span></div>
            <h3>{language === 'bn' ? 'আপনি কী নিয়ে কথা বলতে চান?' : 'What would you like help with?'}</h3>
            <p>{language === 'bn' ? 'নিচের একটি বিষয় বেছে নিন, অথবা নিজের প্রশ্ন লিখুন।' : 'Choose a starting point below, or write a question in your own words.'}</p>
          </div> : <div className="guide-thread" ref={threadRef} role="log" aria-live="polite" aria-label="Conversation">
            <AnimatePresence initial={false}>
              {messages.map((message) => <motion.article key={message.id} className={`guide-chat-message ${message.from}`} initial={{ opacity: 0, y: 12, scale: .985 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ duration: .28, ease: [0.22, 1, 0.36, 1] }}>
                {message.from === 'guide' && <span className="guide-message-avatar"><Sparkles size={16}/></span>}
                <div className="guide-message-content">
                  <span className="guide-message-author">{message.from === 'guide' ? 'SAFEVOICE GUIDE' : 'YOU'}</span>
                  <div className="guide-message-bubble">
                    {message.from === 'guide' && !message.text ? <span className="guide-typing-dots"><i/><i/><i/></span> : <span>{message.text}</span>}
                    {message.from === 'guide' && message.text && streaming?.id === message.id && <i className="guide-type-cursor"/>}
                  </div>
                  {message.from === 'guide' && message.text && streaming?.id !== message.id && <button type="button" className="sv-guide-copy" onClick={() => void copyReply(message.id, message.text)} aria-label={language === 'bn' ? 'উত্তর কপি করুন' : 'Copy answer'}>{copiedId === message.id ? <Check size={16}/> : <Copy size={16}/>}<span>{copiedId === message.id ? (language === 'bn' ? 'কপি হয়েছে' : 'Copied') : (language === 'bn' ? 'কপি' : 'Copy')}</span></button>}
                </div>
                {message.from === 'user' && <span className="guide-user-avatar">{userInitials}</span>}
              </motion.article>)}
            </AnimatePresence>
          </div>}

          <div className="guide-prompt-section">
            <div className="guide-prompt-heading"><span>{language === 'bn' ? 'এখান থেকে শুরু করতে পারেন' : 'A place to start'}</span><small>{language === 'bn' ? 'একটি বেছে নিন' : 'Choose a prompt'}</small></div>
            <div className="guide-prompt-grid">
              {prompts.map((prompt, index) => <motion.button type="button" key={prompt} className={`guide-prompt-card prompt-${index + 1}`} onClick={() => { setInput(prompt); document.getElementById('guide-message-input')?.focus(); }} disabled={isTyping || isListening} whileHover={{ y: -2 }} whileTap={{ scale: .985 }}>
                <span className="guide-prompt-icon">{index === 0 ? <FileText size={17}/> : index === 1 ? <Route size={17}/> : <HeartHandshake size={17}/>}</span>
                <span>{prompt}</span><ArrowUpRight size={15} className="guide-prompt-arrow"/>
              </motion.button>)}
            </div>
          </div>

          <form className="guide-composer-v2 sv-voice-composer" onSubmit={(event: FormEvent<HTMLFormElement>) => { event.preventDefault(); send(input); }}>
            <label className="guide-composer-label" htmlFor="guide-message-input">{language === 'bn' ? 'আপনার প্রশ্ন' : 'YOUR MESSAGE'}</label>
            <div className="guide-composer-field">
              <textarea id="guide-message-input" rows={1} maxLength={2500} readOnly={isListening} value={input} onChange={(event) => setInput(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); send(input); } }} placeholder={language === 'bn' ? 'আপনি কী জানতে চান? এখানে লিখুন...' : 'Ask a question or tell me what you need...'} aria-label="Write a message" />
              <button type="button" className={`sv-guide-mic ${isListening ? 'is-listening' : ''}`} onClick={toggleVoice} disabled={!VoiceConstructor || isTyping} aria-pressed={isListening} aria-label={isListening ? 'Stop voice input' : 'Start voice input'} title={isListening ? 'Stop voice input' : 'Voice input (browser speech service)'}>{isListening ? <MicOff size={20}/> : <Mic size={20}/>}</button>
              <button type="submit" disabled={input.trim().length < 2 || isTyping || isListening} aria-label="Send message to SafeVoice AI" title="Send message"><Send size={18}/></button>
            </div>
            {isListening && <div className="sv-guide-listening" role="status"><span/><strong>{language === 'bn' ? 'শুনছি…' : 'Listening…'}</strong><small>{language === 'bn' ? 'থামিয়ে লেখা দেখে পাঠান' : 'Stop, review, then send'}</small></div>}
          </form>
        </div>
      </section>

      <aside className="guide-aside guide-aside-v2">
        <div className="guide-privacy-panel">
          <div className="guide-aside-icon privacy"><ShieldCheck size={19}/></div>
          <span className="guide-aside-kicker">YOUR PRIVACY</span>
          <h3>{language === 'bn' ? 'আপনার গল্প, আপনার নিয়ন্ত্রণে।' : 'Your story belongs to you.'}</h3>
          <p>{language === 'bn' ? 'ব্যক্তিগত পরিচয় প্রকাশ করে এমন তথ্য শেয়ার করার আগে ভেবে নিন।' : 'You choose what to share. Avoid names, phone numbers, addresses, or details that could identify you when using AI guidance.'}</p>
          <div className="guide-privacy-points"><span><Check size={14}/> {language === 'bn' ? 'নিজের গতিতে কথা বলুন' : 'Go at your own pace'}</span><span><Check size={14}/> {language === 'bn' ? 'পরিচয় গোপন রাখুন' : 'Leave out identifying details'}</span></div>
          <span className="guide-privacy-watermark"><ShieldCheck size={90}/></span>
        </div>

        <div className="guide-resource-panel">
          <div className="guide-resource-heading"><div><span className="guide-aside-kicker">HELPFUL RESOURCES</span><h3>{language === 'bn' ? 'আরও সহায়তা' : 'Find more support'}</h3></div><span className="guide-resource-spark"><HeartHandshake size={18}/></span></div>
          <button type="button" onClick={() => onToast('Counselling support', 'A reviewed directory of local counselling services will be added in a future phase.')}><span className="resource-icon rose"><HeartHandshake size={17}/></span><span><strong>Counselling support</strong><small>Talk with someone qualified</small></span><ArrowUpRight size={16}/></button>
          <button type="button" onClick={() => onToast('Legal information', 'Verified legal-aid information will be added after review.')}><span className="resource-icon sage"><ShieldCheck size={17}/></span><span><strong>Legal information</strong><small>Understand possible options</small></span><ArrowUpRight size={16}/></button>
          <button type="button" onClick={() => onToast('Emergency support', 'If you are in immediate danger, contact local emergency services or a trusted person nearby.')}><span className="resource-icon sand"><LifeBuoy size={17}/></span><span><strong>Emergency support</strong><small>When you need help now</small></span><ArrowUpRight size={16}/></button>
        </div>

        <div className="guide-emergency-panel"><span className="guide-emergency-icon"><LifeBuoy size={18}/></span><div><strong>Need help right now?</strong><p>If you are in immediate danger, contact local emergency services or someone you trust nearby.</p></div></div>
      </aside>
    </div>
  </PageMotion>;
}
function ActivityPage({ activities, reports, contactsCount, notifications, onToast }: { activities: ActivityItem[]; reports: ReportItem[]; contactsCount: number; notifications: NotificationItem[]; onToast: (title: string, body?: string) => void }) {
  const journeyCount = activities.filter((item) => item.type.startsWith('journey')).length;
  const alertActivities: ActivityItem[] = notifications.map((item) => ({ id: item.id, type: 'alert', title: item.title, detail: item.body, createdAt: item.createdAt, icon: Bell, time: displayTime(item.createdAt), tone: 'lilac' }));
  const [tab, setTab] = useState<'All activity' | 'Reports' | 'Journeys' | 'Alerts'>('All activity');
  const [filterOpen, setFilterOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [reportStatus, setReportStatus] = useState('All statuses');
  const [openMenu, setOpenMenu] = useState<string | null>(null);
  const tabs = ['All activity', 'Reports', 'Journeys', 'Alerts'] as const;

  const visibleActivities = (tab === 'Alerts' ? alertActivities : activities).filter((item) => {
    if (tab === 'Reports' && !item.title.toLowerCase().includes('report')) return false;
    if (tab === 'Journeys' && !item.title.toLowerCase().includes('journey')) return false;
    if (tab === 'Alerts') return true;
    const text = `${item.title} ${item.detail}`.toLowerCase();
    return !query.trim() || text.includes(query.trim().toLowerCase());
  });

  const visibleReports = reports.filter((report) => {
    const matchesStatus = reportStatus === 'All statuses' || report.status === reportStatus;
    const text = `${report.id} ${report.category} ${report.area} ${report.status}`.toLowerCase();
    return matchesStatus && (!query.trim() || text.includes(query.trim().toLowerCase()));
  });

  const resetFilters = () => {
    setQuery('');
    setReportStatus('All statuses');
  };

  return <PageMotion className="inner-page activity-page-v2">
    <PageHeading
      eyebrow="YOUR PERSONAL TIMELINE"
      title="Activity"
      subtitle="A private overview of your reports, journeys, and safety actions."
      action={<div className="activity-filter-wrap">
        <motion.button type="button" className={`outline-button activity-filter-trigger ${filterOpen ? 'is-open' : ''}`} onClick={() => setFilterOpen((value) => !value)} whileTap={{ scale: .97 }} aria-expanded={filterOpen}>
          <SlidersHorizontal size={16}/><span>Filter</span><ChevronDown size={14} className="activity-filter-chevron"/>
        </motion.button>
        <AnimatePresence>
          {filterOpen && <motion.div className="activity-filter-panel" initial={{ opacity: 0, y: 8, scale: .98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 6, scale: .98 }} transition={{ duration: .18 }}>
            <div className="activity-filter-panel-head"><strong>Refine activity</strong><button type="button" onClick={() => setFilterOpen(false)} aria-label="Close filters"><X size={15}/></button></div>
            <label className="activity-search-field"><Search size={15}/><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search reports or activity" /></label>
            <label className="activity-status-field"><span>Report status</span><select value={reportStatus} onChange={(event) => setReportStatus(event.target.value)}><option>All statuses</option><option>Submitted</option><option>Under review</option><option>Verified</option></select></label>
            <div className="activity-filter-actions"><button type="button" onClick={resetFilters}>Reset</button><button type="button" className="activity-filter-done" onClick={() => setFilterOpen(false)}>Apply filters</button></div>
          </motion.div>}
        </AnimatePresence>
      </div>}
    />

    <section className="activity-metrics" aria-label="Activity summary">
      <motion.div className="activity-metric-card metric-report" initial={{ opacity: 0, y: 15 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: .04, duration: .42 }} whileHover={{ y: -3 }}>
        <div className="activity-metric-top"><span className="activity-metric-icon"><FileText size={19}/></span><span className="activity-metric-caption">YOUR RECORDS</span></div>
        <div className="activity-metric-bottom"><strong>{reports.length}</strong><span>Reports created</span></div>
        <span className="activity-metric-accent"/>
      </motion.div>
      <motion.div className="activity-metric-card metric-journey" initial={{ opacity: 0, y: 15 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: .11, duration: .42 }} whileHover={{ y: -3 }}>
        <div className="activity-metric-top"><span className="activity-metric-icon"><Route size={19}/></span><span className="activity-metric-caption">ON THE MOVE</span></div>
        <div className="activity-metric-bottom"><strong>{journeyCount}</strong><span>Journey actions</span></div>
        <span className="activity-metric-accent"/>
      </motion.div>
      <motion.div className="activity-metric-card metric-circle" initial={{ opacity: 0, y: 15 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: .18, duration: .42 }} whileHover={{ y: -3 }}>
        <div className="activity-metric-top"><span className="activity-metric-icon"><Users size={19}/></span><span className="activity-metric-caption">PEOPLE YOU TRUST</span></div>
        <div className="activity-metric-bottom"><strong>{contactsCount}</strong><span>Trusted contacts</span></div>
        <span className="activity-metric-accent"/>
      </motion.div>
    </section>

    <div className="activity-tabs-row">
      <div className="activity-tabs activity-tabs-v2" role="tablist" aria-label="Activity type">
        {tabs.map((item) => <button type="button" role="tab" aria-selected={tab === item} key={item} className={tab === item ? 'active' : ''} onClick={() => { setTab(item); setOpenMenu(null); }}>
          {item}{item === 'Alerts' && <span className="activity-tab-count">{notifications.filter((notification) => !notification.read).length}</span>}
          {tab === item && <motion.span className="activity-tab-indicator" layoutId="activity-tab-indicator" transition={{ type: 'spring', stiffness: 420, damping: 34 }}/>}
        </button>)}
      </div>
      <span className="activity-result-count">{tab === 'Alerts' ? `${visibleActivities.length} alerts` : `${visibleActivities.length} ${visibleActivities.length === 1 ? 'update' : 'updates'}`}</span>
    </div>

    <div className="activity-board">
      <motion.section className="activity-timeline-panel" initial={{ opacity: 0, y: 15 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: .16, duration: .45 }}>
        <div className="activity-panel-heading">
          <div><span className="activity-panel-kicker">YOUR TIMELINE</span><h2>Recent activity</h2><p>Small steps and important updates, all in one place.</p></div>
          <span className="activity-latest-pill"><span/> Latest first</span>
        </div>
        <div className="activity-event-list">
          <AnimatePresence mode="popLayout" initial={false}>
            {visibleActivities.map((item, index) => {
              const eventKey = `${item.title}-${index}`;
              return <motion.article className="activity-event" key={eventKey} layout initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: .24, delay: index * .035 }}>
                <div className={`activity-event-icon ${item.tone}`}><item.icon size={18} strokeWidth={1.8}/></div>
                <div className="activity-event-copy"><div className="activity-event-title-row"><strong>{item.title}</strong><span className={`activity-event-tag ${item.tone}`}>{item.type.includes('alert') ? 'ALERT' : item.title.toLowerCase().includes('report') ? 'REPORT' : item.title.toLowerCase().includes('journey') ? 'JOURNEY' : 'CIRCLE'}</span></div><p>{item.detail}</p><span className="activity-event-time"><Clock3 size={12}/>{item.time}</span></div>
                <div className="activity-event-menu-wrap">
                  <button type="button" className="activity-event-menu" aria-label={`More about ${item.title}`} aria-expanded={openMenu === eventKey} onClick={() => setOpenMenu(openMenu === eventKey ? null : eventKey)}><MoreHorizontal size={19}/></button>
                  <AnimatePresence>{openMenu === eventKey && <motion.div className="activity-event-popover" initial={{ opacity: 0, y: 5, scale: .97 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 4, scale: .97 }}><button type="button" onClick={() => { onToast(item.title, item.detail); setOpenMenu(null); }}>View details</button></motion.div>}</AnimatePresence>
                </div>
              </motion.article>;
            })}
          </AnimatePresence>
          {visibleActivities.length === 0 ? <div className="activity-empty-state"><span className="activity-empty-icon">{tab === 'Alerts' ? <Bell size={22}/> : <Search size={22}/>}</span><strong>{tab === 'Alerts' ? 'You’re all caught up' : 'No matching activity'}</strong><p>{tab === 'Alerts' ? 'New safety alerts and notifications will appear here.' : 'Try another search or reset your filters to see more updates.'}</p>{tab !== 'Alerts' && <button type="button" onClick={resetFilters}>Clear filters</button>}</div> : null}
        </div>
        <div className="activity-timeline-foot"><ShieldCheck size={15}/><span>Your activity is private and visible only in your personal space.</span></div>
      </motion.section>

      <motion.aside className="activity-reports-panel" initial={{ opacity: 0, y: 15 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: .23, duration: .45 }}>
        <div className="activity-panel-heading reports-heading-v2"><div><span className="activity-panel-kicker">REPORT HISTORY</span><h2>Your reports</h2><p>Follow the status of reports you have shared.</p></div><span className="activity-report-total">{reports.length}<small>total</small></span></div>
        <div className="activity-report-list">
          {visibleReports.map((report, index) => <motion.div className="activity-report-row" key={report.id} initial={{ opacity: 0, x: 8 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: .08 + index * .05 }}>
            <span className="activity-report-icon"><FileText size={16}/></span>
            <div className="activity-report-copy"><strong>{report.category}</strong><span>{report.area}</span><small>{report.id} <i/> {displayTime(report.date)}</small></div>
            <span className={`report-status ${report.status.toLowerCase().replace(/\s+/g, '-')}`}>{report.status}</span>
          </motion.div>)}
          {visibleReports.length === 0 && <div className="activity-report-empty"><Search size={19}/><span>No reports match these filters.</span></div>}
        </div>
        <Link to="/report" className="activity-create-report"><span className="activity-create-icon"><FileText size={17}/></span><span><strong>Create a report</strong><small>Share a concern when you feel ready</small></span><ArrowRight size={18}/></Link>
        <div className="activity-privacy-card"><span><ShieldCheck size={17}/></span><div><strong>Your privacy comes first</strong><p>Your report details are kept within your private space. Exact locations are not shown on the public risk map.</p></div></div>
      </motion.aside>
    </div>
  </PageMotion>;
}
type AdminTab = 'overview' | 'reports' | 'users' | 'emergency' | 'audit';
type AdminOverviewData = {
  users: { total: number; active: number; suspended: number; admins: number; newLast7Days: number };
  reports: { total: number; pending: number; verified: number };
  journeys: { active: number; needsAttention: number };
  emergencies: { active: number };
};
type AdminUserRow = { id: string; fullName: string; email: string; role: 'user' | 'reviewer' | 'admin'; active: boolean; createdAt: string };
type AdminReportRow = { id: string; category: string; area: string; description: string; anonymous: boolean; reporterName: string | null; status: string; createdAt: string };
type AdminEmergencyRow = { id: string; alertType: string; eventStatus: string; deliveryStatus: string; deliveryChannel: string; locationIncluded: boolean; createdAt: string; resolvedAt: string | null; userName: string; recipientCount: number };
type AdminAuditRow = { id: string; action: string; targetType: string; targetId: string | null; metadata: Record<string, unknown>; createdAt: string; actorName: string; actorEmail: string };
type AdminAnalyticsData = { reportTrend: Array<{ day: string; count: number }>; reportCategories: Array<{ category: string; count: number }>; journeysByStatus: Array<{ status: string; count: number }> };

function AdminPage({ user }: { user: SafeVoiceUser }) {
  const isAdmin = user.role === 'admin';
  const [tab, setTab] = useState<AdminTab>('overview');
  const [filter, setFilter] = useState('all');
  const [searchInput, setSearchInput] = useState('');
  const [userSearch, setUserSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('all');
  const [userStatusFilter, setUserStatusFilter] = useState('all');
  const [overview, setOverview] = useState<AdminOverviewData | null>(null);
  const [analytics, setAnalytics] = useState<AdminAnalyticsData | null>(null);
  const [reports, setReports] = useState<AdminReportRow[]>([]);
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [emergencies, setEmergencies] = useState<AdminEmergencyRow[]>([]);
  const [auditLogs, setAuditLogs] = useState<AdminAuditRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busyUser, setBusyUser] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError('');
    const load = async () => {
      try {
        if (tab === 'overview') {
          const [overviewResult, analyticsResult] = await Promise.all([
            apiRequest<AdminOverviewData>('/admin/overview'),
            apiRequest<AdminAnalyticsData>('/admin/analytics'),
          ]);
          if (alive) { setOverview(overviewResult); setAnalytics(analyticsResult); }
        } else if (tab === 'reports') {
          const result = await apiRequest<{ reports: AdminReportRow[] }>(`/admin/reports?status=${encodeURIComponent(filter)}`);
          if (alive) setReports(result.reports || []);
        } else if (tab === 'users' && isAdmin) {
          const params = new URLSearchParams({ status: userStatusFilter, role: roleFilter, q: userSearch, limit: '100' });
          const result = await apiRequest<AdminUserRow[]>(`/admin/users?${params.toString()}`);
          if (alive) setUsers(result || []);
        } else if (tab === 'emergency') {
          const result = await apiRequest<AdminEmergencyRow[]>('/admin/emergency-alerts?limit=100');
          if (alive) setEmergencies(result || []);
        } else if (tab === 'audit' && isAdmin) {
          const result = await apiRequest<AdminAuditRow[]>('/admin/audit-logs?limit=100');
          if (alive) setAuditLogs(result || []);
        }
      } catch (err) {
        if (alive) setError((err as Error).message || 'Could not load this admin view.');
      } finally {
        if (alive) setLoading(false);
      }
    };
    void load();
    return () => { alive = false; };
  }, [tab, filter, userSearch, roleFilter, userStatusFilter, refreshKey, isAdmin]);

  const updateReportStatus = async (id: string, status: string) => {
    try {
      await apiRequest(`/admin/reports/${encodeURIComponent(id)}/status`, { method: 'PATCH', body: JSON.stringify({ status }) });
      setRefreshKey((value) => value + 1);
    } catch (err) { setError((err as Error).message); }
  };

  const updateUserStatus = async (row: AdminUserRow) => {
    const nextActive = !row.active;
    const action = nextActive ? 'reactivate' : 'suspend';
    if (!window.confirm(`Are you sure you want to ${action} ${row.fullName}'s account?`)) return;
    setBusyUser(row.id);
    setError('');
    try {
      await apiRequest(`/admin/users/${encodeURIComponent(row.id)}/status`, { method: 'PATCH', body: JSON.stringify({ active: nextActive }) });
      setRefreshKey((value) => value + 1);
    } catch (err) { setError((err as Error).message); }
    finally { setBusyUser(''); }
  };

  const updateUserRole = async (row: AdminUserRow, role: string) => {
    if (!['user', 'reviewer', 'admin'].includes(role) || role === row.role) return;
    if (!window.confirm(`Change ${row.fullName}'s role from ${row.role} to ${role}?`)) return;
    setBusyUser(row.id);
    setError('');
    try {
      await apiRequest(`/admin/users/${encodeURIComponent(row.id)}/role`, { method: 'PATCH', body: JSON.stringify({ role }) });
      setRefreshKey((value) => value + 1);
    } catch (err) { setError((err as Error).message); }
    finally { setBusyUser(''); }
  };

  const tabs: Array<{ id: AdminTab; label: string; icon: IconType; adminOnly?: boolean }> = [
    { id: 'overview', label: 'Overview', icon: Activity },
    { id: 'reports', label: 'Incident reports', icon: FileText },
    { id: 'users', label: 'Users', icon: Users, adminOnly: true },
    { id: 'emergency', label: 'Emergency events', icon: ShieldAlert },
    { id: 'audit', label: 'Audit trail', icon: ShieldCheck, adminOnly: true },
  ];
  const visibleTabs = tabs.filter((item) => !item.adminOnly || isAdmin);
  const maxTrend = Math.max(1, ...(analytics?.reportTrend || []).map((item) => item.count));

  return <PageMotion className="inner-page admin-page sv-admin-page">
    <PageHeading eyebrow="SAFEVOICE OPERATIONS" title="Admin workspace" subtitle="A secure view of community activity, reports and safety operations." action={<span className="admin-badge"><Building2 size={14}/> {isAdmin ? 'ADMIN WORKSPACE' : 'REVIEWER WORKSPACE'}</span>}/>
    <div className="sv-admin-toolbar">
      <div className="sv-admin-tabs" role="group" aria-label="Admin sections">
        {visibleTabs.map((item) => <button type="button" key={item.id} aria-pressed={tab === item.id} className={tab === item.id ? 'active' : ''} onClick={() => setTab(item.id)}><item.icon size={16}/><span>{item.label}</span></button>)}
      </div>
      <button type="button" className="sv-admin-refresh" onClick={() => setRefreshKey((value) => value + 1)} disabled={loading} aria-label="Refresh admin data" title="Refresh"><RefreshCw size={16} className={loading ? 'is-spinning' : ''}/></button>
    </div>
    {error && <div className="sv-admin-error" role="alert"><AlertTriangle size={17}/><span>{error}</span><button type="button" onClick={() => setRefreshKey((value) => value + 1)}>Try again</button></div>}
    {loading && <div className="sv-admin-loading"><span className="sv-admin-spinner"/>Loading secure admin data…</div>}

    {!loading && tab === 'overview' && overview && <>
      <div className="sv-admin-stats">
        <div className="sv-admin-stat stat-users"><span className="sv-admin-stat-icon"><Users size={18}/></span><small>Registered users</small><strong>{overview.users.total.toLocaleString()}</strong><span>{overview.users.newLast7Days} joined in the last 7 days</span></div>
        <div className="sv-admin-stat stat-reports"><span className="sv-admin-stat-icon"><FileText size={18}/></span><small>Incident reports</small><strong>{overview.reports.total.toLocaleString()}</strong><span>{overview.reports.pending} awaiting review</span></div>
        <div className="sv-admin-stat stat-journeys"><span className="sv-admin-stat-icon"><Route size={18}/></span><small>Active journeys</small><strong>{overview.journeys.active.toLocaleString()}</strong><span>{overview.journeys.needsAttention} need attention</span></div>
        <div className="sv-admin-stat stat-emergency"><span className="sv-admin-stat-icon"><ShieldAlert size={18}/></span><small>Active SOS events</small><strong>{overview.emergencies.active.toLocaleString()}</strong><span>Current open events</span></div>
      </div>
      <div className="sv-admin-overview-grid">
        <section className="sv-admin-panel sv-admin-chart-panel">
          <div className="sv-admin-panel-heading"><div><span className="sv-admin-kicker">COMMUNITY ACTIVITY</span><h2>Report activity</h2><p>Incident reports created over the last seven days.</p></div><span className="sv-admin-panel-icon"><Activity size={18}/></span></div>
          <div className="sv-admin-chart" aria-label="Seven day report trend">
            {(analytics?.reportTrend || []).map((item) => <div className="sv-admin-chart-day" key={item.day}><strong>{item.count}</strong><span className="sv-admin-chart-track"><i style={{ height: `${item.count === 0 ? 0 : Math.max(4, (item.count / maxTrend) * 100)}%` }}/></span><small>{item.day.slice(5)}</small></div>)}
          </div>
          <div className="sv-admin-chart-footer"><span><i/> Daily reports</span><strong>{overview.reports.verified} verified overall</strong></div>
        </section>
        <section className="sv-admin-panel sv-admin-breakdown-panel">
          <div className="sv-admin-panel-heading"><div><span className="sv-admin-kicker">REPORT MIX</span><h2>Categories</h2><p>Most reported incident categories.</p></div><span className="sv-admin-panel-icon"><SlidersHorizontal size={18}/></span></div>
          {(analytics?.reportCategories || []).length ? (analytics?.reportCategories || []).map((item) => {
            const maximum = Math.max(1, ...(analytics?.reportCategories || []).map((entry) => entry.count));
            return <div className="sv-admin-category" key={item.category}><div><span>{item.category}</span><strong>{item.count}</strong></div><span className="sv-admin-category-track"><i style={{ width: `${Math.max(3, item.count / maximum * 100)}%` }}/></span></div>;
          }) : <div className="sv-admin-empty">Category data will appear when reports are submitted.</div>}
          <div className="sv-admin-mini-stats"><span><strong>{overview.users.active}</strong> active accounts</span><span><strong>{overview.users.suspended}</strong> suspended</span></div>
        </section>
      </div>
      <div className="sv-admin-security-note"><ShieldCheck size={18}/><div><strong>Privacy-aware administration</strong><span>Anonymous report identities remain hidden. Emergency oversight excludes private message content and precise coordinates.</span></div></div>
    </>}

    {!loading && tab === 'reports' && <section className="sv-admin-panel sv-admin-list-panel">
      <div className="sv-admin-panel-heading"><div><span className="sv-admin-kicker">COMMUNITY REVIEW</span><h2>Incident reports</h2><p>Review submissions without exposing anonymous reporter identities.</p></div><select value={filter} onChange={(event) => setFilter(event.target.value)} aria-label="Filter reports"><option value="all">All reports</option><option value="submitted">Submitted</option><option value="under_review">Under review</option><option value="verified">Verified</option><option value="closed">Closed</option><option value="rejected">Rejected</option></select></div>
      <div className="sv-admin-table-wrap"><table role="table" data-sv-admin-responsive="v1" className="sv-admin-table"><thead role="rowgroup"><tr role="row"><th role="columnheader" scope="col">REPORT</th><th role="columnheader" scope="col">AREA</th><th role="columnheader" scope="col">SUBMITTED</th><th role="columnheader" scope="col">REVIEW STATUS</th></tr></thead><tbody role="rowgroup">{reports.map((report) => <tr role="row" key={report.id}><td role="cell" data-label="Report"><strong>{report.category}</strong><small>{report.anonymous ? 'Anonymous reporter' : report.reporterName || 'Identified reporter'}</small><small>{report.description.slice(0, 110)}{report.description.length > 110 ? '…' : ''}</small></td><td role="cell" data-label="Area">{report.area}</td><td role="cell" data-label="Submitted">{displayTime(report.createdAt)}</td><td role="cell" data-label="Review status"><select aria-label={`Update status for ${report.id}`} value={report.status} onChange={(event) => void updateReportStatus(report.id, event.target.value)}><option value="submitted">Submitted</option><option value="under_review">Under review</option><option value="verified">Verified</option><option value="closed">Closed</option><option value="rejected">Rejected</option></select></td></tr>)}</tbody></table></div>
      {reports.length === 0 && <div className="sv-admin-empty">No reports match this filter.</div>}
    </section>}

    {!loading && tab === 'users' && isAdmin && <section className="sv-admin-panel sv-admin-list-panel">
      <div className="sv-admin-panel-heading"><div><span className="sv-admin-kicker">ACCESS CONTROL</span><h2>User management</h2><p>Manage account access and roles. Passwords and private profile details are never displayed.</p></div><span className="sv-admin-total">{users.length} accounts</span></div>
      <div className="sv-admin-user-filters"><form onSubmit={(event) => { event.preventDefault(); setUserSearch(searchInput.trim()); }}><Search size={16}/><input value={searchInput} onChange={(event) => setSearchInput(event.target.value)} placeholder="Search name or email" aria-label="Search users"/><button type="submit">Search</button></form><select value={userStatusFilter} onChange={(event) => setUserStatusFilter(event.target.value)} aria-label="Filter account status"><option value="all">All accounts</option><option value="active">Active</option><option value="suspended">Suspended</option></select><select value={roleFilter} onChange={(event) => setRoleFilter(event.target.value)} aria-label="Filter account role"><option value="all">All roles</option><option value="user">User</option><option value="reviewer">Reviewer</option><option value="admin">Admin</option></select></div>
      <div className="sv-admin-table-wrap"><table role="table" data-sv-admin-responsive="v1" className="sv-admin-table sv-admin-users-table"><thead role="rowgroup"><tr role="row"><th role="columnheader" scope="col">ACCOUNT</th><th role="columnheader" scope="col">ROLE</th><th role="columnheader" scope="col">STATUS</th><th role="columnheader" scope="col">ACCESS</th></tr></thead><tbody role="rowgroup">{users.map((row) => <tr role="row" key={row.id}><td role="cell" data-label="Account"><strong>{row.fullName}</strong><small>{row.email}</small><small>Joined {displayTime(row.createdAt)}</small></td><td role="cell" data-label="Role"><select value={row.role} disabled={busyUser === row.id || row.id === user.id} onChange={(event) => void updateUserRole(row, event.target.value)} aria-label={`Change role for ${row.fullName}`}><option value="user">User</option><option value="reviewer">Reviewer</option><option value="admin">Admin</option></select></td><td role="cell" data-label="Status"><span className={`sv-admin-status ${row.active ? 'is-active' : 'is-suspended'}`}>{row.active ? 'Active' : 'Suspended'}</span></td><td role="cell" data-label="Access"><button type="button" className={`sv-admin-user-action ${row.active ? 'is-suspend' : 'is-reactivate'}`} disabled={busyUser === row.id || row.id === user.id} onClick={() => void updateUserStatus(row)}>{busyUser === row.id ? 'Saving…' : row.active ? 'Suspend' : 'Reactivate'}</button></td></tr>)}</tbody></table></div>
      {users.length === 0 && <div className="sv-admin-empty">No accounts match your search.</div>}
      <div className="sv-admin-footnote"><ShieldCheck size={15}/> You cannot suspend your own account or remove the final active administrator.</div>
    </section>}

    {!loading && tab === 'emergency' && <section className="sv-admin-panel sv-admin-list-panel">
      <div className="sv-admin-panel-heading"><div><span className="sv-admin-kicker">SAFETY OPERATIONS</span><h2>Emergency events</h2><p>Monitor SOS lifecycle and handoff status. Private message content and exact location are excluded.</p></div><span className="sv-admin-total">{emergencies.filter((item) => item.eventStatus === 'active').length} active</span></div>
      <div className="sv-admin-table-wrap"><table role="table" data-sv-admin-responsive="v1" className="sv-admin-table"><thead role="rowgroup"><tr role="row"><th role="columnheader" scope="col">ACCOUNT</th><th role="columnheader" scope="col">EVENT</th><th role="columnheader" scope="col">RECIPIENTS</th><th role="columnheader" scope="col">LOCATION</th><th role="columnheader" scope="col">CREATED</th></tr></thead><tbody role="rowgroup">{emergencies.map((item) => <tr role="row" key={item.id}><td role="cell" data-label="Account"><strong>{item.userName}</strong><small>{item.id.slice(0, 8)}</small></td><td role="cell" data-label="Event"><span className={`sv-admin-status ${item.eventStatus === 'active' ? 'is-alert' : 'is-neutral'}`}>{item.eventStatus.replace(/_/g, ' ')}</span><small>{item.deliveryStatus.replace(/_/g, ' ')} · {item.deliveryChannel}</small></td><td role="cell" data-label="Recipients">{item.recipientCount}</td><td role="cell" data-label="Location">{item.locationIncluded ? 'Shared by user' : 'Not included'}</td><td role="cell" data-label="Created">{displayTime(item.createdAt)}</td></tr>)}</tbody></table></div>
      {emergencies.length === 0 && <div className="sv-admin-empty">No emergency events have been recorded.</div>}
    </section>}

    {!loading && tab === 'audit' && isAdmin && <section className="sv-admin-panel sv-admin-list-panel">
      <div className="sv-admin-panel-heading"><div><span className="sv-admin-kicker">ACCOUNTABILITY</span><h2>Administrative audit trail</h2><p>Recent administrative actions and their recorded targets.</p></div><span className="sv-admin-total">{auditLogs.length} entries</span></div>
      <div className="sv-admin-audit-list">{auditLogs.map((item) => <article className="sv-admin-audit-item" key={item.id}><span className="sv-admin-audit-icon"><ShieldCheck size={16}/></span><div><strong>{item.action.replace(/[._]/g, ' ')}</strong><p>{item.actorName}{item.actorEmail ? ` · ${item.actorEmail}` : ''} <span>→ {item.targetType}{item.targetId ? ` · ${item.targetId.slice(0, 12)}` : ''}</span></p><small>{displayTime(item.createdAt)}{Object.keys(item.metadata || {}).length ? ` · ${JSON.stringify(item.metadata)}` : ''}</small></div></article>)}{auditLogs.length === 0 && <div className="sv-admin-empty">Administrative actions will appear here when recorded.</div>}</div>
    </section>}
  </PageMotion>;
}
function SettingsPage({ user, onSave, onLogout, onToast }: { user: SafeVoiceUser; onSave: (settings: Partial<Pick<SafeVoiceUser, 'fullName' | 'preferredLanguage' | 'privateMode' | 'safetyNotifications'>>) => Promise<void>; onLogout: () => void; onToast: (title: string, body?: string) => void }) {
  const [language, setLanguage] = useState(user.preferredLanguage === 'bn' ? 'বাংলা' : 'English');
  const [privateMode, setPrivateMode] = useState(user.privateMode);
  const [alerts, setAlerts] = useState(user.safetyNotifications);
  const [saving, setSaving] = useState(false);
  useEffect(() => { setLanguage(user.preferredLanguage === 'bn' ? 'বাংলা' : 'English'); setPrivateMode(user.privateMode); setAlerts(user.safetyNotifications); }, [user.id, user.preferredLanguage, user.privateMode, user.safetyNotifications]);
  const save = async (patch: Partial<Pick<SafeVoiceUser, 'fullName' | 'preferredLanguage' | 'privateMode' | 'safetyNotifications'>>) => {
    setSaving(true);
    try { await onSave(patch); onToast('Settings saved', 'Your preferences have been updated.'); }
    catch (error) { onToast('Could not save settings', (error as Error).message); }
    finally { setSaving(false); }
  };
  const editName = () => {
    const value = window.prompt('Update your display name', user.fullName);
    if (value && value.trim() && value.trim() !== user.fullName) void save({ fullName: value.trim() });
  };
  return <PageMotion className="inner-page"><PageHeading eyebrow="YOUR PREFERENCES" title="Settings" subtitle="Manage your profile, privacy, and how SafeVoice communicates with you."/>
    <div className="settings-layout"><div className="settings-card"><div className="settings-section-title"><UserRound size={18}/><div><strong>Profile information</strong><span>Your personal details</span></div></div><div className="profile-edit-row"><div className="avatar profile-large">{initialsFor(user.fullName)}</div><div><strong>{user.fullName}</strong><span>{user.email}</span></div><button className="outline-button small" onClick={editName} disabled={saving}>Edit profile</button></div><div className="settings-divider"/><div className="settings-section-title"><Globe2 size={18}/><div><strong>Language</strong><span>Choose your preferred language</span></div></div><div className="settings-control-row"><span>App language</span><select value={language} disabled={saving} onChange={(e) => { const value = e.target.value; setLanguage(value); void save({ preferredLanguage: value === 'বাংলা' ? 'bn' : 'en' }); }}><option>English</option><option>বাংলা</option></select></div><div className="settings-divider"/><div className="settings-section-title"><LockKeyhole size={18}/><div><strong>Privacy & safety</strong><span>Control your visibility and alerts</span></div></div><SettingToggle title="Private space" description="Keep your activity and profile private." value={privateMode} onChange={(value) => { setPrivateMode(value); void save({ privateMode: value }); }}/><SettingToggle title="Safety notifications" description="Receive in-app check-in reminders and important updates." value={alerts} onChange={(value) => { setAlerts(value); void save({ safetyNotifications: value }); }}/><div className="settings-divider"/><button className="danger-link" onClick={onLogout}><LogOut size={16}/> Sign out of SafeVoice</button>{saving && <div className="field-hint">Saving your preferences…</div>}</div><aside className="settings-side-card"><ShieldCheck size={25}/><h3>Your safety, your settings.</h3><p>SafeVoice is designed to give you control over what you share, when you share it, and with whom.</p><span>ACCOUNT SETTINGS</span></aside></div>
  </PageMotion>;
}
function SettingToggle({ title, description, value, onChange }: { title: string; description: string; value: boolean; onChange: (value: boolean) => void }) {
  return <div className="setting-toggle-row"><div><strong>{title}</strong><span>{description}</span></div><button type="button" className={`toggle ${value ? 'on' : ''}`} onClick={() => onChange(!value)} aria-label={`Toggle ${title}`}><span/></button></div>;
}


function LandingPage() {
  return (
    <motion.main className="sv-landing sv-glass-landing" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: .4 }}>
      <div className="svgl-inner">
        <header className="svgl-top">
          <Link to="/" className="svgl-eyebrow" aria-label="SafeVoice AI home"><span className="svgl-dot"/> A SAFER WAY FORWARD</Link>
          <span className="svgl-values"><span className="svgl-dot"/> SAFETY · TRUST · CARE</span>
        </header>
        <section className="svgl-hero" aria-labelledby="svgl-heading">
          <div className="svgl-visual" aria-hidden="true">
            <div className="svgl-artwork"><img src="/safevoice-glass-shield.webp" alt="" fetchPriority="high" width={892} height={669}/></div>
            <span className="svgl-glint"/><span className="svgl-glint svgl-glint-two"/>
          </div>
          <motion.div className="svgl-copy" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: .6, delay: .08 }}>
            <h1 id="svgl-heading">A Safer World <span>Together</span></h1>
            <p className="svgl-description">Safety check-ins, alerts and thoughtful support — helping you feel safer, more connected and in control.</p>
            <div className="svgl-actions">
              <Link className="svgl-button svgl-admin" to="/admin-login"><ShieldCheck size={20}/><span>Admin Access</span><ArrowRight size={20}/></Link>
              <Link className="svgl-button svgl-user" to="/user-login"><Users size={20}/><span>User Access</span><ArrowRight size={20}/></Link>
            </div>
            <p className="svgl-trust"><ShieldCheck size={17}/><span>Your safety</span><i/><span>Our priority</span><i/><span>Always by your side</span></p>
          </motion.div>
        </section>
        <section className="svgl-features" aria-label="SafeVoice AI features">
          <div className="svgl-feature"><span><ShieldAlert size={23}/></span><strong>Emergency SOS</strong></div>
          <div className="svgl-feature"><span><Users size={23}/></span><strong>Trusted Circle</strong></div>
          <div className="svgl-feature"><span><Bell size={23}/></span><strong>Safety Alerts</strong></div>
          <div className="svgl-feature"><span><Sparkles size={23}/></span><strong>AI-Powered Safety</strong></div>
        </section>
        <footer className="svgl-footer"><span>© {new Date().getFullYear()} SafeVoice AI</span><span>Your safety, our priority.</span></footer>
      </div>
    </motion.main>
  );
}

// SAFEVOICE_SESSION_EVALUATION_V2
// Never bundle an administrator password. Explicit preparation, same-tab only, HTTPS or localhost.
function AdminEvaluation({ onFill }: { onFill: (value: string) => void }) {
  const available = window.isSecureContext;
  const storageKey = 'safevoice.sessionEvaluation.v2';
  const [saved, setSaved] = useState(() => {
    if (!available) return '';
    try {
      const data = JSON.parse(sessionStorage.getItem(storageKey) || 'null');
      if (data && typeof data.password === 'string' && data.expires > Date.now()) return data.password as string;
      sessionStorage.removeItem(storageKey);
    } catch { /* storage may be unavailable */ }
    return '';
  });
  const [draft, setDraft] = useState('');
  const [open, setOpen] = useState(false);
  const [feedback, setFeedback] = useState('');
  useEffect(() => {
    if (!available || !saved) return;
    const timer = window.setInterval(() => {
      try {
        const data = JSON.parse(sessionStorage.getItem(storageKey) || 'null');
        if (!data || data.expires <= Date.now()) {
          sessionStorage.removeItem(storageKey);
          setSaved('');
          setFeedback('Evaluation access expired. Set it up again.');
        }
      } catch { setSaved(''); }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [available, saved]);
  if (!available) return <small>Password preparation requires a secure HTTPS connection.</small>;
  const save = () => {
    if (draft.length < 8 || draft.length > 128) { setFeedback('Enter your current admin password (8–128 characters).'); return; }
    try {
      sessionStorage.setItem(storageKey, JSON.stringify({ password: draft, expires: Date.now() + 2 * 60 * 60 * 1000 }));
      setSaved(draft); setDraft(''); setOpen(false); setFeedback('Evaluation card ready for this tab.');
    } catch { setFeedback('Browser session storage is unavailable. Please sign in manually.'); }
  };
  const clear = () => {
    try { sessionStorage.removeItem(storageKey); } catch { /* ignore */ }
    setSaved(''); setDraft(''); setOpen(false); setFeedback('Evaluation password cleared.');
  };
  const copyPassword = async () => {
    try { await navigator.clipboard.writeText(saved); setFeedback('Password copied.'); }
    catch { setFeedback('Clipboard unavailable. Use Fill password or select the text.'); }
  };
  return <div className="sv-evaluation-card">
    <div className="sv-evaluation-top"><span><LockKeyhole size={16}/> Classroom evaluation</span><span className="sv-evaluation-tag">This tab only</span></div>
    {saved ? <>
      <div className="sv-evaluation-password"><div><span>Admin password</span><strong>{saved}</strong></div><button type="button" onClick={() => void copyPassword()}><Copy size={15}/> Copy</button></div>
      <div className="sv-evaluation-actions"><button type="button" onClick={() => { onFill(saved); setFeedback('Password filled. Select Sign in to continue.'); }}>Fill password <ArrowRight size={15}/></button><button type="button" onClick={clear}>Clear</button></div>
      <small>Visible in this browser tab for up to 2 hours. Clear after evaluation.</small>
    </> : <>
      <small>Prepare a copyable password for classroom evaluation in this browser tab. It is not published to other visitors.</small>
      {!open ? <button type="button" className="sv-evaluation-setup" onClick={() => { setOpen(true); setFeedback(''); }}>Prepare evaluation <ArrowRight size={15}/></button> : <div className="sv-evaluation-editor"><label htmlFor="sv-evaluation-secret">Current admin password</label><input id="sv-evaluation-secret" type="password" value={draft} onChange={e => setDraft(e.target.value)} autoComplete="off" maxLength={128} placeholder="Enter password privately"/><div className="sv-evaluation-actions"><button type="button" onClick={save}>Show for evaluation</button><button type="button" onClick={() => { setOpen(false); setDraft(''); setFeedback(''); }}>Cancel</button></div></div>}
    </>}
    {feedback && <span className="sv-evaluation-feedback" role="status">{feedback}</span>}
  </div>;
}

function AdminLoginPage({ onLogin, busy, error }: { onLogin: (username: string, password: string) => Promise<void>; busy: boolean; error: string }) {
  const [username, setUsername] = useState('Sadia Tabassum Raisa');
  const [password, setPassword] = useState('');
  const [visible, setVisible] = useState(false);
  const [copied, setCopied] = useState(false);
  const submit = (event: FormEvent) => { event.preventDefault(); void onLogin(username.trim(), password); };
  const copyUsername = async () => {
    try {
      await navigator.clipboard.writeText(username);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };
  return (
    <motion.main className="sv-auth-page sv-admin-auth" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: .45 }}>
      <div className="sv-auth-top"><Link to="/" className="sv-brand-lockup"><span className="sv-brand-mark"><ShieldCheck size={23}/></span><span><strong>SafeVoice <em>AI</em></strong><small>Your Safety, Our Priority</small></span></Link><Link to="/" className="sv-back-link"><ArrowLeft size={15}/> Back to home</Link></div>
      <div className="sv-auth-grid">
        <section className="sv-auth-story">
          <div className="sv-auth-story-orbit"/>
          <span className="sv-auth-story-icon"><ShieldCheck size={34}/></span>
          <span className="sv-auth-kicker">PRIVATE ADMINISTRATION</span>
          <h1>Lead with care.<br/><em>Protect with purpose.</em></h1>
          <p>Manage the SafeVoice safety space with responsible access, clear oversight and privacy at every step.</p>
          <div className="sv-auth-story-foot"><LockKeyhole size={15}/> Secure administrator access</div>
        </section>
        <section className="sv-auth-card">
          <span className="sv-auth-card-icon"><ShieldCheck size={22}/></span>
          <span className="sv-auth-kicker">ADMIN PORTAL</span>
          <h2>Welcome back.</h2>
          <p>Sign in to your SafeVoice administration space.</p>
          <div className="sv-credential-card">
            <div className="sv-credential-heading"><span><UserRound size={15}/> Administrator username</span><button type="button" onClick={() => void copyUsername()}><Copy size={13}/>{copied ? 'Copied' : 'Copy'}</button></div>
            <strong>{username}</strong>
            <AdminEvaluation onFill={setPassword}/>
          </div>
          <form onSubmit={submit} className="sv-auth-form">
            <label htmlFor="sv-admin-username">Username</label>
            <input id="sv-admin-username" value={username} onChange={(event) => setUsername(event.target.value)} autoComplete="username" minLength={3} maxLength={80} required/>
            <label htmlFor="sv-admin-password">Password</label>
            <div className="sv-auth-password"><input id="sv-admin-password" type={visible ? 'text' : 'password'} value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Enter your private password" autoComplete="current-password" minLength={8} maxLength={128} required/><button type="button" onClick={() => setVisible((value) => !value)} aria-label={visible ? 'Hide password' : 'Show password'}>{visible ? <EyeOff size={17}/> : <Eye size={17}/>}</button></div>
            {error && <div className="sv-auth-error" role="alert">{error}</div>}
            <button className="sv-auth-submit" type="submit" disabled={busy}>{busy ? 'Verifying access…' : 'Sign in to Admin Portal'} {!busy && <ArrowRight size={17}/>}</button>
          </form>
          <div className="sv-auth-secure-note"><LockKeyhole size={14}/> Passwords are hashed on the server.</div>
        </section>
      </div>
      <div className="sv-auth-bottom">SafeVoice AI <span>•</span> Private administration</div>
    </motion.main>
  );
}

function AdminPasswordPage({ busy, onSubmit }: { busy: boolean; onSubmit: (currentPassword: string, newPassword: string) => Promise<void> }) {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [visible, setVisible] = useState(false);
  const [error, setError] = useState('');
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError('');
    if (newPassword !== confirmPassword) { setError('The new passwords do not match.'); return; }
    try { await onSubmit(currentPassword, newPassword); }
    catch (requestError) { setError((requestError as Error).message); }
  };
  return (
    <motion.main className="sv-auth-page sv-password-setup" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}>
      <div className="sv-auth-top"><span className="sv-brand-lockup"><span className="sv-brand-mark"><ShieldCheck size={23}/></span><span><strong>SafeVoice <em>AI</em></strong><small>Your Safety, Our Priority</small></span></span><span className="sv-nav-badge"><LockKeyhole size={14}/> Private setup</span></div>
      <section className="sv-password-card">
        <span className="sv-auth-card-icon"><LockKeyhole size={22}/></span>
        <span className="sv-auth-kicker">ONE-TIME SECURITY STEP</span>
        <h1>Create your private admin password.</h1>
        <p>Before opening the administration dashboard, replace the temporary password with a strong password only you know.</p>
        <form className="sv-auth-form" onSubmit={submit}>
          <label htmlFor="sv-current-password">Temporary password</label>
          <input id="sv-current-password" type={visible ? 'text' : 'password'} value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} autoComplete="current-password" required/>
          <label htmlFor="sv-new-password">New password</label>
          <input id="sv-new-password" type={visible ? 'text' : 'password'} value={newPassword} onChange={(event) => setNewPassword(event.target.value)} autoComplete="new-password" minLength={12} maxLength={128} required/>
          <label htmlFor="sv-confirm-password">Confirm new password</label>
          <input id="sv-confirm-password" type={visible ? 'text' : 'password'} value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} autoComplete="new-password" minLength={12} maxLength={128} required/>
          <button type="button" className="sv-password-visibility" onClick={() => setVisible((value) => !value)}>{visible ? <EyeOff size={14}/> : <Eye size={14}/>} {visible ? 'Hide passwords' : 'Show passwords'}</button>
          <small className="sv-password-hint">Use at least 12 characters. A unique passphrase is recommended.</small>
          {error && <div className="sv-auth-error" role="alert">{error}</div>}
          <button className="sv-auth-submit" type="submit" disabled={busy}>{busy ? 'Updating password…' : 'Save password and continue'} {!busy && <ArrowRight size={17}/>}</button>
        </form>
      </section>
      <div className="sv-auth-bottom">This step protects the administrator account before dashboard access.</div>
    </motion.main>
  );
}

function LoginPage({ onLogin, onRegister, busy, error }: { onLogin: (email: string, password: string) => Promise<void>; onRegister: (fullName: string, email: string, password: string) => Promise<void>; busy: boolean; error: string }) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [visible, setVisible] = useState(false);
  const submit = (e: FormEvent) => { e.preventDefault(); if (mode === 'login') void onLogin(email, password); else void onRegister(fullName, email, password); };
  return <PageMotion className="login-page sv-user-login"><div className="login-card"><Link to="/" className="sv-login-back"><ArrowLeft size={14}/> Back to SafeVoice</Link><div className="brand-mark"><ShieldCheck size={24}/></div><Eyebrow>{mode === 'login' ? 'USER PORTAL · SAFEVOICE AI' : 'CREATE YOUR PRIVATE SPACE'}</Eyebrow><h1>{mode === 'login' ? 'A space that puts you first.' : 'Your safety space starts here.'}</h1><p>{mode === 'login' ? 'Sign in to continue to your personal safety space.' : 'Create a secure account to keep your reports and safety plans private.'}</p><form onSubmit={submit}>{mode === 'register' && <><label className="field-label" htmlFor="auth-name">Full name</label><input id="auth-name" type="text" value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Your full name" autoComplete="name" minLength={2} maxLength={80} required/> </>}<label className="field-label" htmlFor="auth-email">Email address</label><input id="auth-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" autoComplete="email" required/><label className="field-label" htmlFor="auth-password">Password</label><div className="password-input"><input id="auth-password" type={visible ? 'text' : 'password'} value={password} onChange={(e) => setPassword(e.target.value)} placeholder={mode === 'register' ? 'At least 8 characters' : 'Enter your password'} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} minLength={8} maxLength={128} required/><button type="button" onClick={() => setVisible(!visible)} aria-label={visible ? 'Hide password' : 'Show password'}>{visible ? <EyeOff size={17}/> : <Eye size={17}/>}</button></div>{error && <div className="auth-error" role="alert">{error}</div>}<button className="primary-button full-button" type="submit" disabled={busy}>{busy ? 'Please wait…' : mode === 'login' ? 'Sign in' : 'Create account'} {!busy && <ArrowRight size={16}/>}</button></form><div className="login-switch">{mode === 'login' ? 'New to SafeVoice?' : 'Already have an account?'} <button type="button" onClick={() => setMode(mode === 'login' ? 'register' : 'login')}>{mode === 'login' ? 'Create account' : 'Sign in'}</button></div><div className="login-note"><LockKeyhole size={13}/> Passwords are securely hashed. Your session is protected.</div></div><div className="login-decoration"><div className="login-orbit"/><Shield size={95}/><span>SAFEVOICE AI</span></div></PageMotion>;
}
function EmergencyModal({ contacts, activeAlert, onClose, onConfirm, onCloseAlert }: {
  contacts: ContactItem[];
  activeAlert: EmergencyAlert | null;
  onClose: () => void;
  onConfirm: (input: EmergencyInput) => Promise<EmergencyAlert>;
  onCloseAlert: (alertId: string, outcome: 'resolve' | 'cancel') => Promise<void>;
}) {
  const [note, setNote] = useState('');
  const [location, setLocation] = useState<EmergencyLocation | null>(null);
  const [locationBusy, setLocationBusy] = useState(false);
  const [locationError, setLocationError] = useState('');
  const [selectedContactIds, setSelectedContactIds] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [alert, setAlert] = useState<EmergencyAlert | null>(activeAlert);
  const [closing, setClosing] = useState(false);

  useEffect(() => { setAlert(activeAlert); }, [activeAlert?.id]);

  const acceptedContacts = contacts.filter((contact) => contact.consentStatus === 'accepted' || contact.status.toLowerCase() === 'accepted');
  const captureLocation = () => {
    if (!navigator.geolocation) {
      setLocationError('Location is not available in this browser. You can continue without it.');
      return;
    }
    setLocationBusy(true);
    setLocationError('');
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setLocation({
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
          accuracy: position.coords.accuracy,
        });
        setLocationBusy(false);
        setLocationError('');
      },
      (geoError) => {
        const message = geoError.code === geoError.PERMISSION_DENIED
          ? 'Location permission was not granted. You can continue without sharing it.'
          : geoError.code === geoError.TIMEOUT
            ? 'Location took too long to load. Please try again or continue without it.'
            : 'Could not get your location. You can continue without it.';
        setLocationError(message);
        setLocationBusy(false);
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 15000 },
    );
  };

  const activate = async () => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const created = await onConfirm({
        note: note.trim(),
        locationIncluded: Boolean(location),
        locationAccuracyMeters: location ? Math.round(location.accuracy) : null,
        contactIds: selectedContactIds,
      });
      setAlert(created);
    } catch (requestError) {
      setError((requestError as Error).message || 'Could not activate SOS. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const buildMessage = () => {
    const lines = [
      'SafeVoice AI SOS: I may need help. Please contact me as soon as possible.',
      (note.trim() || alert?.note || '') ? `Message: ${note.trim() || alert?.note || ''}` : '',
      location ? `My current location: https://www.google.com/maps?q=${location.latitude},${location.longitude}` : '',
      'This message was prepared by me to share manually.',
    ].filter(Boolean);
    return lines.join('\n');
  };

  const shareWith = (recipient: EmergencyRecipient) => {
    const message = encodeURIComponent(buildMessage());
    if (recipient.channel === 'email') {
      const subject = encodeURIComponent('SafeVoice AI — I may need help');
      window.location.href = `mailto:${encodeURIComponent(recipient.method)}?subject=${subject}&body=${message}`;
      return;
    }
    window.open(`https://wa.me/?text=${message}`, '_blank', 'noopener,noreferrer');
  };

  const copyMessage = async () => {
    try {
      await navigator.clipboard.writeText(buildMessage());
      setError('');
    } catch {
      setError('Could not copy the message. Use the share option instead.');
    }
  };

  const closeAlert = async (outcome: 'resolve' | 'cancel') => {
    if (!alert || closing) return;
    setClosing(true);
    setError('');
    try {
      await onCloseAlert(alert.id, outcome);
      setAlert(null);
      onClose();
    } catch (closeError) {
      setError((closeError as Error).message || 'Could not update this SOS event.');
    } finally {
      setClosing(false);
    }
  };

  return <Modal title="Emergency SOS" subtitle={alert ? 'Your safety event is active.' : 'Create a safety alert and choose how you want to share it.'} onClose={busy || closing ? () => {} : onClose} tone="emergency">
    {!alert ? <div className="emergency-sos-content">
      <div className="emergency-sos-intro">
        <span className="emergency-sos-icon"><ShieldAlert size={27}/></span>
        <div><strong>Need urgent help?</strong><p>Activate an SOS event, then choose a way to contact someone you trust.</p></div>
      </div>
      <label className="emergency-sos-label" htmlFor="emergency-sos-note">A short message (optional)</label>
      <textarea id="emergency-sos-note" className="emergency-sos-note" value={note} onChange={(event) => setNote(event.target.value.slice(0, 300))} maxLength={300} placeholder="Tell your trusted contact what is happening…" rows={3}/>
      <div className="emergency-sos-location">
        <button type="button" className={`outline-button emergency-location-button ${location ? 'is-ready' : ''}`} onClick={captureLocation} disabled={locationBusy}>
          {locationBusy ? <span className="emergency-mini-spinner"/> : <LocateFixed size={16}/>} {locationBusy ? 'Getting location…' : location ? 'Location added' : 'Add my current location'}
        </button>
        {location && <span className="emergency-location-status"><CheckCircle2 size={14}/> Location ready · ±{Math.round(location.accuracy)} m</span>}
        {locationError && <p className="emergency-inline-error">{locationError}</p>}
        <p className="emergency-sos-hint">Your precise coordinates are not saved to the database. They are only included if you manually share the prepared message.</p>
      </div>
      <div className="emergency-sos-contacts">
        <div className="emergency-sos-section-heading"><strong>Who would you like to contact?</strong><span>Optional</span></div>
        {acceptedContacts.length ? <div className="emergency-sos-contact-list">
          {acceptedContacts.slice(0, 5).map((contact) => <label className="emergency-sos-contact" key={contact.id}>
            <input type="checkbox" checked={selectedContactIds.includes(contact.id)} onChange={(event) => setSelectedContactIds((current) => event.target.checked ? [...current, contact.id].slice(0, 5) : current.filter((id) => id !== contact.id))}/>
            <span className="emergency-sos-contact-avatar">{contact.initials}</span>
            <span className="emergency-sos-contact-copy"><strong>{contact.name}</strong><small>{contact.method}</small></span>
            <span className="emergency-sos-contact-type">{contact.method.includes('@') ? <Mail size={14}/> : <MessageCircle size={14}/>}</span>
          </label>)}
        </div> : <div className="emergency-sos-no-contacts">No accepted contacts yet. You can still activate SOS and call emergency services.<Link to="/trusted" onClick={onClose}>Manage Trusted Circle</Link></div>}
      </div>
      {error && <div className="emergency-sos-error" role="alert">{error}</div>}
      <div className="emergency-sos-actions">
        <button type="button" className="outline-button" onClick={onClose} disabled={busy}>Go back</button>
        <button type="button" className="danger-button" onClick={() => void activate()} disabled={busy}>{busy ? 'Activating…' : 'Activate SOS'} <ShieldAlert size={16}/></button>
      </div>
      <a className="emergency-call-link" href="tel:999"><PhoneCall size={15}/> Call 999 from this device</a>
      <p className="emergency-sos-delivery-note">SafeVoice records this event in your account. It does not automatically send SMS, WhatsApp messages or emergency calls.</p>
    </div> : <div className="emergency-sos-active-content">
      <div className="emergency-sos-active-banner"><span><CheckCircle2 size={21}/></span><div><strong>SOS event recorded</strong><p>Created {displayTime(alert.createdAt)} · In-app record</p></div></div>
      <p className="emergency-sos-share-copy">Choose a contact below to open WhatsApp or email with a message you can review and send. Nothing is sent automatically.</p>
      {!location && <div className="emergency-sos-location-reminder"><MapPin size={15}/> Location was not retained. Capture your current location again if you want to include it in a new share message.<button type="button" onClick={captureLocation} disabled={locationBusy}>{locationBusy ? 'Getting location…' : 'Capture location'}</button></div>}
      {locationError && <p className="emergency-inline-error">{locationError}</p>}
      {alert.recipients.length ? <div className="emergency-sos-share-list">{alert.recipients.map((recipient) => <div className="emergency-sos-share-row" key={recipient.id}>
        <span className="emergency-sos-contact-avatar">{initialsFor(recipient.name)}</span>
        <span className="emergency-sos-contact-copy"><strong>{recipient.name}</strong><small>{recipient.method}</small></span>
        <button type="button" className="emergency-sos-share-button" onClick={() => shareWith(recipient)}>{recipient.channel === 'email' ? <Mail size={14}/> : <MessageCircle size={14}/>} {recipient.channel === 'email' ? 'Email' : 'WhatsApp'}</button>
      </div>)}</div> : <div className="emergency-sos-no-contacts">No contacts were selected for this SOS. You can copy a message or call 999.</div>}
      <div className="emergency-sos-secondary-actions"><button type="button" className="outline-button" onClick={() => void copyMessage()}><Copy size={15}/> Copy SOS message</button><a className="danger-button emergency-sos-call" href="tel:999"><PhoneCall size={15}/> Call 999</a></div>
      {error && <div className="emergency-sos-error" role="alert">{error}</div>}
      <div className="emergency-sos-resolve-actions"><button type="button" className="primary-button" onClick={() => void closeAlert('resolve')} disabled={closing}>{closing ? 'Updating…' : 'I am safe — resolve SOS'} <CheckCircle2 size={15}/></button><button type="button" className="text-link emergency-sos-cancel" onClick={() => void closeAlert('cancel')} disabled={closing}>Cancel false alarm</button></div>
      <p className="emergency-sos-delivery-note">No external alert has been delivered by SafeVoice. Use the share actions above or contact emergency services directly if needed.</p>
    </div>}
  </Modal>;
}

function Modal({ title, subtitle, children, onClose, tone = 'default' }: { title: string; subtitle: string; children: ReactNode; onClose: () => void; tone?: string }) {
  return <motion.div className="modal-backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}><motion.div className={`modal-card ${tone}`} initial={{ opacity: 0, y: 22, scale: .97 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 15, scale: .98 }} transition={{ duration: .22 }}><button className="modal-close" onClick={onClose} aria-label="Close"><X size={18}/></button><div className="modal-heading"><h2>{title}</h2><p>{subtitle}</p></div>{children}</motion.div></motion.div>;
}

export default App;
