import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowUpRight, CalendarDays, Clock3, MapPin, RefreshCw, Search, Wifi, WifiOff } from 'lucide-react';
import { ALL_DISTRICTS, districtKey, matchesDistrictFilter, resolveDistrict, type DistrictMatch } from './districts';
import './discovery.css';

type PrizePool = { total_prize_pool: number | null; distribution: Array<{ position: string; amount: number | null }> };
type Hackathon = { banner_url?: string | null; poster_url?: string | null; organizer?: string | null; id: string; title: string; platform: string; mode: string; location?: string | null; venue?: string | null; address?: string | null; city?: string | null; state?: string | null; country?: string | null; start_date?: string | null; end_date?: string | null; registration_end?: string | null; url: string; registration_url?: string | null; prize_pool?: PrizePool | string | null; prize_pool_text?: string | null; tags?: string[] };
type DiscoveryResponse = { status: string; count: number; platform_counts: Record<string, number>; generated_at: string | null; data: Hackathon[]; loading?: boolean; stale?: boolean };
const platforms = ['Devfolio', 'Unstop', 'Devpost', 'MLH', 'HackerEarth', 'Hack2Skill', 'Devnovate'];
const ALL_DISTRICTS_LABEL = 'All districts';
// Keep discovery controls while navigating between the list and event details.
type DiscoveryFilters = { search: string; platform: string; mode: string; districtFilter: string; page: number };
const EVENTS_PER_PAGE = 12;
let discoveryFilters: DiscoveryFilters = { search: '', platform: 'All platforms', mode: 'All modes', districtFilter: ALL_DISTRICTS, page: 1 };
type DiscoveryCache = { events: Hackathon[]; platformCounts: Record<string, number>; generatedAt: string | null; connected: boolean; loading: boolean; stale: boolean };
const DISCOVERY_STORAGE_KEY = 'kahe-discovery-snapshot-v1';
function readStoredDiscoveryCache(): DiscoveryCache | null {
  try {
    if (typeof window === 'undefined') return null;
    const raw = window.localStorage.getItem(DISCOVERY_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as DiscoveryCache;
    return Array.isArray(parsed.events) ? { ...parsed, loading: false } : null;
  } catch { return null; }
}
function persistDiscoveryCache(snapshot: DiscoveryCache | null) {
  try {
    if (typeof window !== 'undefined' && snapshot) window.localStorage.setItem(DISCOVERY_STORAGE_KEY, JSON.stringify(snapshot));
  } catch { /* Storage may be unavailable or full; in-memory discovery still works. */ }
}
let discoveryCache: DiscoveryCache | null = readStoredDiscoveryCache();
let discoveryInFlight: Promise<DiscoveryCache> | null = null;
let discoveryCacheVersion = 0;

/** Clear session-scoped results when the authenticated user signs out. */
export function clearDiscoveryCache() {
  discoveryCacheVersion += 1;
  discoveryCache = null;
  discoveryInFlight = null;
  try { if (typeof window !== 'undefined') window.localStorage.removeItem(DISCOVERY_STORAGE_KEY); } catch { /* Ignore unavailable storage. */ }
}

async function getDiscoverySnapshot(forceRefresh = false, bypassCache = false): Promise<DiscoveryCache> {
  if (!forceRefresh && !bypassCache && discoveryCache) return discoveryCache;
  if (!discoveryInFlight) {
    const requestVersion = discoveryCacheVersion;
    discoveryInFlight = (async () => {
      const eventsUrl = forceRefresh ? '/api/discovery/hackathons?refresh=true' : '/api/discovery/hackathons';
      const [eventsResponse, healthResponse] = await Promise.all([
        fetch(eventsUrl, { credentials: 'same-origin' }),
        fetch('/api/discovery/status', { credentials: 'same-origin' }),
      ]);
      const health = healthResponse.ok ? await healthResponse.json() : { connected: false };
      if (!eventsResponse.ok) {
        const problem = await eventsResponse.json().catch(() => ({}));
        throw new Error(problem.detail || `Could not load events (HTTP ${eventsResponse.status}).`);
      }
      const result = await eventsResponse.json() as DiscoveryResponse;
      if (!Array.isArray(result.data)) throw new Error('The scraper response did not contain an event list.');
      return { events: result.data, platformCounts: result.platform_counts || {}, generatedAt: result.generated_at || null, connected: Boolean(health.connected), loading: Boolean(result.loading), stale: Boolean(result.stale) };
    })().then(snapshot => {
      if (requestVersion === discoveryCacheVersion && !snapshot.loading) { discoveryCache = snapshot; persistDiscoveryCache(snapshot); }
      return snapshot;
    }).finally(() => {
      if (requestVersion === discoveryCacheVersion) discoveryInFlight = null;
    });
  }
  return discoveryInFlight;
}

/** Start the first discovery fetch as soon as an authenticated session is ready. */
export async function prefetchDiscovery() {
  if (discoveryCache) return;
  try { await getDiscoverySnapshot(true); } catch { /* DiscoveryPage displays the actionable error and retry control. */ }
}

export function getCachedHackathonDetails(id: string) {
  const event = discoveryCache?.events.find(item => item.id === id);
  if (!event) return null;
  return {
    ...event,
    event_start_date: event.start_date,
    event_end_date: event.end_date,
    registration_deadline: event.registration_end,
    event_url: event.url,
  };
}
function formatDate(value?: string | null) { if (!value) return 'Date not listed'; const date = new Date(value); return Number.isNaN(date.getTime()) ? 'Date not listed' : new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: 'numeric' }).format(date); }
function eventStatus(event: Hackathon) { const close = event.registration_end || event.end_date; if (!close) return 'Dates not listed'; const date = new Date(close); return Number.isNaN(date.getTime()) ? 'Dates not listed' : (date.getTime() < Date.now() ? 'Registration closed' : 'Registration open'); }
function normalizedMode(mode: string) { const value = mode.toLowerCase(); if (value.includes('online')) return 'Online'; if (value.includes('hybrid')) return 'Hybrid'; if (value.includes('offline') || value.includes('on-campus') || value.includes('in-person')) return 'On-campus'; return mode ? mode.charAt(0).toUpperCase() + mode.slice(1) : 'Mode not listed'; }
function locationTag(event: Hackathon) { if (normalizedMode(event.mode) === 'Online') return ''; const ignored = new Set(['tba', 'to be announced', 'unknown', 'location not listed', 'not available']); return [event.location, event.venue, event.address, event.city, event.state].map(value => value?.trim()).filter((value): value is string => Boolean(value && !ignored.has(value.toLowerCase()))).filter((value, index, all) => all.findIndex(item => item.toLowerCase() === value.toLowerCase()) === index).join(', '); }
export function safeEventUrl(value?: string | null) { try { const url = new URL(value || ''); return url.protocol === 'https:' || url.protocol === 'http:' ? url.toString() : null; } catch { return null; } }
function shortDate(value?: string | null) { const date = new Date(value || ''); return Number.isNaN(date.getTime()) ? null : new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }).format(date); }
function duration(event: Hackathon) { const start = shortDate(event.start_date); const end = shortDate(event.end_date); if (start && end) return start === end ? start : `${start} – ${end}`; return start ? `Starts ${start}` : end ? `Ends ${end}` : 'Dates not listed'; }
export function EventCard({ event, onViewDetails }: { event: Hackathon; onViewDetails: (id: string) => void }) {
  const status = eventStatus(event); const mode = normalizedMode(event.mode); const eventUrl = safeEventUrl(event.registration_url) || safeEventUrl(event.url);
  const location = locationTag(event) || (mode === 'Online' ? '' : 'Location to be announced');
  const poster = safeEventUrl(event.banner_url || event.poster_url);
  const [posterFailed,setPosterFailed] = useState(false);
  return <article className="panel event-card">{poster && !posterFailed ? <img className="event-poster" src={poster} alt="Event poster" loading="lazy" onError={()=>setPosterFailed(true)}/> : <div className="event-poster">Source poster unavailable</div>}
    <div className="event-card-top"><span className="platform-label">{event.platform || 'Unknown source'}</span><span className={`event-state ${status === 'Registration open' ? 'open' : status === 'Registration closed' ? 'closed' : 'unknown'}`}>{status}</span></div>
    <h2>{event.title || 'Untitled hackathon'}</h2>
    <div className="event-details"><span>{event.organizer || "Organizer unavailable"}</span><span>Registration deadline: {formatDate(event.registration_end)}</span><span><CalendarDays size={14}/>{duration(event)}</span>{location && <span className="event-location"><MapPin size={14}/>{location}</span>}<span><Clock3 size={14}/>{mode}</span></div>
    <div className="event-actions"><button className="button-secondary" onClick={() => event.id && onViewDetails(event.id)} disabled={!event.id}>View details</button>{eventUrl ? <a className="button-primary" href={eventUrl} target="_blank" rel="noopener noreferrer">Register <ArrowUpRight size={15}/></a> : <span className="event-link-disabled">Registration link unavailable</span>}</div>
  </article>;
}
export function DiscoveryPage({ onViewDetails }: { onViewDetails: (id: string) => void }) {
  const [events, setEvents] = useState<Hackathon[]>(() => discoveryCache?.events ?? []); const [platformCounts, setPlatformCounts] = useState<Record<string, number>>(() => discoveryCache?.platformCounts ?? {}); const [generatedAt, setGeneratedAt] = useState<string | null>(() => discoveryCache?.generatedAt ?? null); const [connected, setConnected] = useState<boolean | null>(() => discoveryCache?.connected ?? null); const [loading, setLoading] = useState(() => discoveryCache === null); const [error, setError] = useState(''); const [search, setSearch] = useState(() => discoveryFilters.search); const [platform, setPlatform] = useState(() => discoveryFilters.platform); const [mode, setMode] = useState(() => discoveryFilters.mode); const [districtFilter, setDistrictFilter] = useState(() => discoveryFilters.districtFilter); const [page, setPage] = useState(() => discoveryFilters.page);
  const [layout,setLayout] = useState("grid");
  const goToPage = (value: number) => { const next = Math.max(1, value); discoveryFilters.page = next; setPage(next); };
  const updateSearch = (value: string) => { discoveryFilters.search = value; setSearch(value); goToPage(1); };
  const updatePlatform = (value: string) => { discoveryFilters.platform = value; setPlatform(value); goToPage(1); };
  const updateMode = (value: string) => { discoveryFilters.mode = value; setMode(value); goToPage(1); };
  const updateDistrict = (value: string) => { discoveryFilters.districtFilter = value; setDistrictFilter(value); goToPage(1); };
  const clearFilters = () => { discoveryFilters = { search: '', platform: 'All platforms', mode: 'All modes', districtFilter: ALL_DISTRICTS, page: 1 }; setSearch(''); setPlatform('All platforms'); setMode('All modes'); setDistrictFilter(ALL_DISTRICTS); setPage(1); };
  const load = useCallback(async (forceRefresh = false) => {
    setLoading(true); setError('');
    try {
      if (!forceRefresh && discoveryCache) {
        setEvents(discoveryCache.events);
        setPlatformCounts(discoveryCache.platformCounts);
        setGeneratedAt(discoveryCache.generatedAt);
        setConnected(discoveryCache.connected);
        setLoading(false);
        return;
      }
      const response = await fetch('/api/discovery/hackathons/stream', { credentials: 'same-origin', headers: { Accept: 'text/event-stream' } });
      if (!response.ok || !response.body) throw new Error('Could not start the live event stream.');
      setConnected(true);
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      const byId = new Map<string, Hackathon>((discoveryCache?.events || []).map(event => [event.id, event]));
      const applyEvents = () => {
        const next = [...byId.values()];
        setEvents(next);
        discoveryCache = { events: next, platformCounts: Object.fromEntries(platforms.map(name => [name.toLowerCase(), next.filter(event => event.platform.toLowerCase() === name.toLowerCase()).length])), generatedAt: new Date().toISOString(), connected: true, loading: true, stale: false };
        persistDiscoveryCache(discoveryCache);
        setPlatformCounts(discoveryCache.platformCounts);
      };
      let complete = false;
      while (!complete) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const frames = buffer.split('\n\n');
        buffer = frames.pop() || '';
        for (const frame of frames) {
          const eventName = frame.match(/^event: (.+)$/m)?.[1];
          const dataLine = frame.split('\n').find(line => line.startsWith('data: '));
          if (!dataLine) continue;
          const payload = JSON.parse(dataLine.slice(6));
          if (eventName === 'hackathon' && payload?.id) {
            byId.set(payload.id, { ...byId.get(payload.id), ...payload });
            applyEvents();
          } else if (eventName === 'complete') {
            complete = true;
            setGeneratedAt(payload.generated_at || new Date().toISOString());
          }
        }
      }
      const finalEvents = [...byId.values()];
      const finalCounts = Object.fromEntries(platforms.map(name => [name.toLowerCase(), finalEvents.filter(event => event.platform.toLowerCase() === name.toLowerCase()).length]));
      discoveryCache = { events: finalEvents, platformCounts: finalCounts, generatedAt: new Date().toISOString(), connected: true, loading: false, stale: false };
      persistDiscoveryCache(discoveryCache);
      setEvents(finalEvents); setPlatformCounts(finalCounts); setGeneratedAt(discoveryCache.generatedAt);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to load hackathons right now.');
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    // Paint the last successful snapshot from local storage immediately, then refresh
    // in the background when it is older than one minute.
    if (discoveryCache) {
      setEvents(discoveryCache.events);
      setPlatformCounts(discoveryCache.platformCounts);
      setGeneratedAt(discoveryCache.generatedAt);
      setConnected(discoveryCache.connected);
      setLoading(false);
    }
    const snapshotAge = discoveryCache?.generatedAt ? Date.now() - new Date(discoveryCache.generatedAt).getTime() : Infinity;
    if (!discoveryCache || !Number.isFinite(snapshotAge) || snapshotAge >= 60_000) void load(true);
    const refresh = () => { void load(true); };
    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') void load(true);
    }, 60_000);
    window.addEventListener('refresh-discovery', refresh);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener('refresh-discovery', refresh);
    };
  }, [load]);
  const districtOptions = useMemo(() => { const matches = new Map<string, DistrictMatch>(); for (const event of events) { const result = resolveDistrict(locationTag(event)); if (result.status === 'matched') matches.set(districtKey(result), result); } return [...matches.entries()].sort(([, a], [, b]) => `${a.district}, ${a.state}`.localeCompare(`${b.district}, ${b.state}`)); }, [events]);
  const filtered = useMemo(() => events.filter(event => { const location = locationTag(event); const district = resolveDistrict(location); const districtText = district.status === 'matched' ? `${district.district} ${district.state}` : ''; const phrase = `${event.title} ${event.platform} ${location} ${districtText} ${(event.tags || []).join(' ')}`.toLowerCase(); if (search.trim() && !phrase.includes(search.trim().toLowerCase())) return false; if (platform !== 'All platforms' && event.platform.toLowerCase() !== platform.toLowerCase()) return false; if (mode === 'Online' && normalizedMode(event.mode) !== 'Online') return false; if (mode === 'On-campus' && normalizedMode(event.mode) !== 'On-campus') return false; if (mode === 'Hybrid' && normalizedMode(event.mode) !== 'Hybrid') return false; return matchesDistrictFilter(location, districtFilter); }), [districtFilter, events, mode, platform, search]);
  const pageCount = Math.max(1, Math.ceil(filtered.length / EVENTS_PER_PAGE));
  const currentPage = Math.min(page, pageCount);
  useEffect(() => { if (page > pageCount) goToPage(pageCount); }, [page, pageCount]);
  const pageEvents = filtered.slice((currentPage - 1) * EVENTS_PER_PAGE, currentPage * EVENTS_PER_PAGE);
  const countsLabel = platforms.map(name => `${name}: ${platformCounts[name.toLowerCase()] || 0}`).join(' · ');
  return <div className="discovery-page"><section className="discovery-toolbar panel"><div className="discovery-intro"><div className={`connection-pill ${connected ? 'connected' : connected === false ? 'disconnected' : 'checking'}`}>{connected ? <Wifi size={14}/> : <WifiOff size={14}/>} {connected ? 'Scraper connected' : connected === false ? 'Scraper unavailable' : 'Checking scraper'}</div><p>Live opportunities aggregated from public hackathon listings. Discovery does not confirm student registration.</p></div><button className="button-secondary refresh-button" onClick={() => void load(true)} disabled={loading}><RefreshCw size={15} className={loading ? 'spin' : ''}/>{loading ? 'Fetching sources…' : 'Refresh events'}</button>
    <div className="discovery-filters"><label className="discovery-search"><Search size={15}/><input aria-label="Search hackathons" value={search} onChange={event => updateSearch(event.target.value)} placeholder="Search by event, platform, or location"/></label><select aria-label="Filter by platform" value={platform} onChange={event => updatePlatform(event.target.value)}><option>All platforms</option>{platforms.map(name => <option key={name}>{name}</option>)}</select><select aria-label="Filter by mode" value={mode} onChange={event => updateMode(event.target.value)}><option>All modes</option><option>Online</option><option>On-campus</option><option>Hybrid</option></select><select aria-label="Filter by district" value={districtFilter} onChange={event => updateDistrict(event.target.value)}><option value={ALL_DISTRICTS}>{ALL_DISTRICTS_LABEL}</option>{districtOptions.map(([key, district]) => <option key={key} value={key}>{district.district}, {district.state}</option>)}</select></div>
    <div className="ws-layout-controls"><label>Layout <select value={layout} onChange={e=>setLayout(e.target.value)}><option value="grid">Grid View</option><option value="list">List View</option></select></label></div><div className="discovery-meta"><span>{loading && events.length === 0 ? 'Loading events…' : `${filtered.length} of ${events.length} events · page ${currentPage} of ${pageCount}`}</span>{generatedAt && <span>Updated {formatDate(generatedAt)}</span>}</div></section>
    {error && <div className="discovery-alert" role="alert"><WifiOff size={17}/><div><strong>Live discovery could not be loaded</strong><p>{error}</p><small>No sample events are substituted for live results.</small></div><button className="button-secondary" onClick={() => void load(true)} disabled={loading}>Try again</button></div>}
    {!error && !loading && events.length === 0 && <section className="panel discovery-empty"><CalendarDays size={23}/><strong>The scraper returned no upcoming events</strong><span>The service is responding, but its current source fetches did not produce active event listings. Try refreshing later.</span>{countsLabel && <small>Source counts: {countsLabel}</small>}</section>}
    {!error && events.length > 0 && !loading && filtered.length === 0 && <section className="panel discovery-empty"><Search size={22}/><strong>No events match these filters</strong><span>Change or clear the search and filters to see more results.</span><button className="button-secondary" onClick={clearFilters}>Clear filters</button></section>}
    {!error && pageEvents.length > 0 && <><div className={"event-grid "+(layout==="list"?"list-view":"")}>{pageEvents.map((event, index) => <EventCard key={event.id || event.url || `${event.title}-${(currentPage - 1) * EVENTS_PER_PAGE + index}`} event={event} onViewDetails={onViewDetails}/>)}</div>{pageCount > 1 && <nav className="discovery-pagination" aria-label="Hackathon result pages"><button className="button-secondary" onClick={() => goToPage(currentPage - 1)} disabled={currentPage === 1}>Previous</button><span>Page {currentPage} of {pageCount}</span><button className="button-secondary" onClick={() => goToPage(currentPage + 1)} disabled={currentPage === pageCount}>Next</button></nav>}</>}
    {events.length > 0 && !loading && <div className="discovery-footer"><span>Returned result counts: {countsLabel || 'not reported'}</span><span>·</span><span>The upstream does not expose per-platform fetch errors; a zero count may mean no matching listings or a source fetch that yielded no results.</span><span>·</span><span>Verify listing details at the event page.</span></div>}</div>;
}
