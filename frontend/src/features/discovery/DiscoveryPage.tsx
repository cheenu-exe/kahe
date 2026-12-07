import { FallbackPoster } from './FallbackPoster';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowDownWideNarrow, ArrowUpRight, CalendarDays, Clock3, MapPin, RefreshCw, Search, Wifi, WifiOff } from 'lucide-react';
import { ALL_DISTRICTS, districtKey, matchesDistrictFilter, resolveDistrict, type DistrictMatch } from './districts';
import './discovery.css';
import { AdvancedFilters, LayoutPicker } from './DiscoveryControls';
import { defaultAdvancedFilters, matchesAdvanced, sortEvents, type AdvancedValues } from './advancedFilters';
import { DiscoverySkeleton, shouldShowDiscoverySkeleton } from './DiscoverySkeleton';

type PrizePool = { total_prize_pool: number | null; distribution: Array<{ position: string; amount: number | null }> };
type Hackathon = { source_platforms?: string[]; source_ids?: string[]; source_links?: {platform:string;url:string}[]; poster_urls?: string[]; banner_url?: string | null; poster_url?: string | null; organizer?: string | null; id: string; title: string; platform: string; mode: string; location?: string | null; venue?: string | null; address?: string | null; city?: string | null; state?: string | null; country?: string | null; start_date?: string | null; end_date?: string | null; registration_end?: string | null; registration_start?: string | null; url: string; registration_url?: string | null; prize_pool?: PrizePool | string | null; prize_pool_text?: string | null; tags?: string[] };
const platforms = ['Devfolio', 'Unstop', 'Devpost', 'MLH', 'HackerEarth', 'Hack2Skill', 'Devnovate'];
let savedAdvanced = defaultAdvancedFilters();
let savedLayout = 'grid';
try { if(typeof window !== 'undefined' && window.localStorage.getItem('kahe-discovery-layout')==='list') savedLayout='list'; } catch { /* Storage unavailable. */ }
// Keep discovery controls while navigating between the list and event details.
type DiscoveryFilters = { search: string; platform: string; mode: string; districtFilter: string; page: number };
const EVENTS_PER_PAGE = 12;
let discoveryFilters: DiscoveryFilters = { search: '', platform: 'All platforms', mode: 'All modes', districtFilter: ALL_DISTRICTS, page: 1 };
type DiscoveryCache = { events: Hackathon[]; platformCounts: Record<string, number>; generatedAt: string | null; connected: boolean; loading: boolean; stale: boolean };
const DISCOVERY_STORAGE_KEY = 'kahe-discovery-snapshot-v2';
const LEGACY_DISCOVERY_STORAGE_KEY = 'kahe-discovery-snapshot-v1';
// Keep source IDs intact for detail lookup and future participation reconciliation.
export function normalizedEventName(title:string) {
  // Treat letter O and digit zero as equivalent ONLY in numeric edition tokens.
  // E.g. Hacksprint 3.O and Hacksprint 3.0, not ordinary words containing O.
  return (title || '').normalize('NFKD').toLowerCase()
    .replace(/\p{M}/gu,'')
    .replace(/[\u200B-\u200D\uFEFF]/g,'')
    .replace(/(\d[.\-]\s*)o\b/g,(_match, prefix:string)=>prefix+'0')
    .replace(/[^\p{L}\p{N}]+/gu,'');
}
function sourcePlatforms(event:Hackathon) {return event.source_platforms?.length?event.source_platforms:[event.platform];}
export function deduplicateEvents(events:Hackathon[]):Hackathon[] {
  // Discovery intentionally groups by normalized title alone, regardless of source dates.
  const groups=new Map<string,Hackathon[]>();
  for(const event of [...events].sort((a,b)=>a.id.localeCompare(b.id))) {
    const name=normalizedEventName(event.title);
    const key=name?'name:'+name:'id:'+event.id;
    const rows=groups.get(key)||[];
    rows.push(event);
    groups.set(key,rows);
  }
  return [...groups.values()].map(rows=>{
    // Deterministic primary ID, independent of scraper arrival order.
    const ordered=[...rows].sort((a,b)=>a.id.localeCompare(b.id));
    const primary=ordered[0];
    const result={...primary};
    for(const row of ordered) {
      for(const [key,value] of Object.entries(row)) {
        if(['id','platform','source_platforms','source_ids','source_links','poster_urls'].includes(key))continue;
        const old=(result as Record<string,unknown>)[key];
        if((old===null||old===undefined||old===''||(Array.isArray(old)&&!old.length))&&value!==null&&value!==undefined&&value!=='') (result as Record<string,unknown>)[key]=value;
      }
    }
    result.source_platforms=[...new Set(ordered.flatMap(sourcePlatforms))];
    result.source_ids=[...new Set(ordered.flatMap(row=>[row.id,...(row.source_ids||[])]))];
    result.source_links=[...new Map(ordered.flatMap(row=>row.source_links?.length?row.source_links:[{platform:row.platform,url:row.registration_url||row.url}]).filter(link=>safeEventUrl(link.url)).map(link=>[link.platform+'|'+link.url,link])).values()];
    result.poster_urls=[...new Set(ordered.flatMap(row=>[row.poster_url,row.banner_url,...(row.poster_urls||[])]).filter((url):url is string=>Boolean(url)))];
    return result;
  });
}
function uniquePlatformCounts(events:Hackathon[]) {return Object.fromEntries(platforms.map(name=>[name.toLowerCase(),events.filter(e=>sourcePlatforms(e).some(p=>p.toLowerCase()===name.toLowerCase())).length]));}

function readStoredDiscoveryCache(): DiscoveryCache | null {
  try {
    if (typeof window === 'undefined') return null;
    const raw = window.localStorage.getItem(DISCOVERY_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as DiscoveryCache;
    if(!Array.isArray(parsed.events))return null;
    const events=deduplicateEvents(parsed.events);
    return {...parsed,events,platformCounts:uniquePlatformCounts(events),loading:false};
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
let discoveryProgress = 'Checking supported sources…';
let discoveryRefreshError = '';
function updateDiscoveryProgress(message: string) {
  discoveryProgress = message;
  window.dispatchEvent(new Event('discovery-progress'));
}
let liveDiscoverySnapshot: DiscoveryCache | null = null;
export function getLiveDiscoverySnapshot() { return liveDiscoverySnapshot ?? discoveryCache; }
export function isDiscoveryRefreshing() { return discoveryInFlight !== null; }

/** Clear session-scoped results when the authenticated user signs out. */
export function clearDiscoveryCache() {
  discoveryCacheVersion += 1;
  discoveryCache = null;
  liveDiscoverySnapshot = null;
  discoveryInFlight = null;
  discoveryProgress = 'Checking supported sources…';
  discoveryRefreshError = '';
  try { if (typeof window !== 'undefined') window.localStorage.removeItem(DISCOVERY_STORAGE_KEY); window.localStorage.removeItem(LEGACY_DISCOVERY_STORAGE_KEY); } catch { /* Ignore unavailable storage. */ }
}

export function getFixedDiscoverySnapshot() { return discoveryCache; }

// Both pages use the same completed snapshot. In-flight results are never persisted.
export async function refreshFixedDiscoverySnapshot(): Promise<DiscoveryCache> {
  if (discoveryInFlight) return discoveryInFlight;
  const version = discoveryCacheVersion;
  discoveryRefreshError = '';
  discoveryProgress = 'Checking supported sources…';
  const request = (async () => {
    const response = await fetch('/api/discovery/hackathons/stream', { credentials: 'same-origin', headers: { Accept: 'text/event-stream' } });
    if (!response.ok || !response.body) throw new Error('Could not start the event stream.');
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '', generatedAt: string | null = null, complete = false;
    const byId = new Map<string,Hackathon>();
    const failed = new Set<string>();
    const publishLive = () => {
      if (version !== discoveryCacheVersion) return;
      const merged = new Map((discoveryCache?.events ?? []).map(event => [event.id,event]));
      for (const [id,event] of byId) merged.set(id,{...merged.get(id),...event});
      if (!merged.size) return;
      const events = deduplicateEvents([...merged.values()]);
      liveDiscoverySnapshot = {events, platformCounts:uniquePlatformCounts(events),generatedAt:discoveryCache?.generatedAt || new Date().toISOString(),connected:true,loading:true,stale:false};
      window.dispatchEvent(new Event('discovery-live-update'));
    };
    try {
      while (!complete) {
        const {value,done} = await reader.read();
        if (done) break;
        buffer += decoder.decode(value,{stream:true});
        const frames = buffer.split('\n\n'); buffer = frames.pop() || '';
        for (const frame of frames) {
          const name = frame.match(/^event: (.+)$/m)?.[1];
          const line = frame.split('\n').find(x=>x.startsWith('data: '));
          if (!line) continue;
          const payload = JSON.parse(line.slice(6));
          if (name === 'hackathon' && payload?.id) {byId.set(payload.id,{...byId.get(payload.id),...payload});publishLive(); if (version === discoveryCacheVersion) updateDiscoveryProgress('Processing event information…');}
          if (name === 'source_done') {
            if (payload.status === 'failed') failed.add(String(payload.platform).toLowerCase());
            const source = platforms.find(p => p.toLowerCase() === String(payload.platform).toLowerCase());
            if (source && version === discoveryCacheVersion) updateDiscoveryProgress(`${source}: ${payload.status === 'failed' ? 'fetch failed' : 'source checked'}. Checking remaining sources…`);
          }
          if (name === 'complete') {complete=true;generatedAt=payload.generated_at || new Date().toISOString();}
        }
      }
    } finally { await reader.cancel().catch(()=>undefined); }
    if (!complete) throw new Error('Refresh did not finish. Previous results retained.');
    if (version !== discoveryCacheVersion) throw new Error('Session changed.');
    // Preserve previous entries for failed sources only.
    for (const event of discoveryCache?.events || []) {
      if (sourcePlatforms(event).every(p=>failed.has(p.toLowerCase())) && !byId.has(event.id)) byId.set(event.id,event);
    }
    if (failed.size && !byId.size) throw new Error('No reliable refreshed events received. Previous results retained.');
    const events = deduplicateEvents([...byId.values()]);
    const snapshot: DiscoveryCache = {events, platformCounts:uniquePlatformCounts(events),generatedAt,connected:true,loading:false,stale:failed.size>0};
    discoveryCache=snapshot; liveDiscoverySnapshot=null; persistDiscoveryCache(snapshot);
    window.dispatchEvent(new Event('discovery-snapshot-updated'));
    return snapshot;
  })();
  discoveryInFlight=request;
  window.dispatchEvent(new Event('discovery-refresh-state'));
  try { return await request; } catch(error) {
    if (version===discoveryCacheVersion) {liveDiscoverySnapshot=null;discoveryRefreshError=error instanceof Error ? error.message : 'Unable to load hackathons.';window.dispatchEvent(new Event('discovery-refresh-failed'));}
    throw error;
  } finally { if (discoveryInFlight===request) {discoveryInFlight=null;window.dispatchEvent(new Event('discovery-refresh-state'));} }
}

export async function prefetchDiscovery() {
  if (!discoveryCache) {try {await refreshFixedDiscoverySnapshot();} catch {/* Manual retry remains available. */}}
}

export function getCachedHackathonDetails(id: string) {
  const event = discoveryCache?.events.find(item => item.id === id || item.source_ids?.includes(id));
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
function posterCandidates(event: Hackathon): string[] {
  return [...new Set([safeEventUrl(event.poster_url),safeEventUrl(event.banner_url),...(event.poster_urls||[]).map(safeEventUrl)].filter((url): url is string => Boolean(url)))];
}
export function EventCard({ event, onViewDetails, failedUrls, onPosterError }: { event: Hackathon; onViewDetails: (id: string) => void; failedUrls?: ReadonlySet<string>; onPosterError?: (url:string)=>void }) {
  const status = eventStatus(event); const mode = normalizedMode(event.mode); const eventUrl = safeEventUrl(event.registration_url) || safeEventUrl(event.url);
  const location = locationTag(event) || (mode === 'Online' ? '' : 'Location to be announced');
  const [localFailures,setLocalFailures] = useState<ReadonlySet<string>>(()=>new Set());
  const failures = failedUrls ?? localFailures;
  const candidates = posterCandidates(event);
  const poster = candidates.find(url=>!failures.has(url));
  const handlePosterError = (url:string) => {
    if(onPosterError) onPosterError(url);
    else setLocalFailures(old=>new Set([...old,url]));
  };
  return <article className="panel event-card">{poster ? <img className="event-poster" src={poster} alt="Event poster" loading="lazy" referrerPolicy="no-referrer" onError={()=>handlePosterError(poster)}/> : <FallbackPoster eventKey={event.id || event.title} className="event-poster"/>}
    <div className="event-card-top"><span className="platform-label">{sourcePlatforms(event).join(' · ') || 'Unknown source'}</span><span className={`event-state ${status === 'Registration open' ? 'open' : status === 'Registration closed' ? 'closed' : 'unknown'}`}>{status}</span></div>
    <h2>{event.title || 'Untitled hackathon'}</h2>
    <div className="event-details"><span>{event.organizer || "Organizer unavailable"}</span><span>Registration deadline: {formatDate(event.registration_end)}</span><span><CalendarDays size={14}/>{duration(event)}</span>{location && <span className="event-location"><MapPin size={14}/>{location}</span>}<span><Clock3 size={14}/>{mode}</span></div>
    {(event.source_links?.length||0)>1&&<div className="event-tags">{event.source_links?.map(link=><a key={link.platform+link.url} href={safeEventUrl(link.url)||undefined} target="_blank" rel="noopener noreferrer">{link.platform}</a>)}</div>}<div className="event-actions"><button className="button-secondary" onClick={() => event.id && onViewDetails(event.id)} disabled={!event.id}>View details</button>{eventUrl ? <a className="button-primary" href={eventUrl} target="_blank" rel="noopener noreferrer">Register <ArrowUpRight size={15}/></a> : <span className="event-link-disabled">Registration link unavailable</span>}</div>
  </article>;
}
export function DiscoveryPage({ onViewDetails }: { onViewDetails: (id: string) => void }) {
  const [events, setEvents] = useState<Hackathon[]>(() => getLiveDiscoverySnapshot()?.events ?? []); const [platformCounts, setPlatformCounts] = useState<Record<string, number>>(() => discoveryCache?.platformCounts ?? {}); const [generatedAt, setGeneratedAt] = useState<string | null>(() => discoveryCache?.generatedAt ?? null); const [connected, setConnected] = useState<boolean | null>(() => discoveryCache?.connected ?? null); const [loading, setLoading] = useState(() => isDiscoveryRefreshing() || discoveryCache === null); const [error, setError] = useState(''); const [progress, setProgress] = useState(() => discoveryProgress); const [search, setSearch] = useState(() => discoveryFilters.search); const [platform, setPlatform] = useState(() => discoveryFilters.platform); const [mode, setMode] = useState(() => discoveryFilters.mode); const [districtFilter, setDistrictFilter] = useState(() => discoveryFilters.districtFilter); const [page, setPage] = useState(() => discoveryFilters.page);
  const [layout,setLayout] = useState(savedLayout);
  const [advanced,setAdvanced] = useState<AdvancedValues>(savedAdvanced);
  const [filtersOpen,setFiltersOpen] = useState(false);
  const changeLayout=(value:string)=>{savedLayout=value;setLayout(value);try{window.localStorage.setItem('kahe-discovery-layout',value);}catch{/* Storage unavailable. */}};
  const [failedUrls,setFailedUrls] = useState<ReadonlySet<string>>(()=>new Set());
  const markPosterFailed = useCallback((url:string)=>setFailedUrls(old=>old.has(url)?old:new Set([...old,url])),[]);
  const goToPage = (value: number) => { const next = Math.max(1, value); discoveryFilters.page = next; setPage(next); };
  const updateSearch = (value: string) => { discoveryFilters.search = value; setSearch(value); goToPage(1); };
  const applyFilters = (value: AdvancedValues) => {savedAdvanced=value;setAdvanced(value);discoveryFilters.platform=value.platform;setPlatform(value.platform);discoveryFilters.mode=value.mode;setMode(value.mode);discoveryFilters.districtFilter=value.district;setDistrictFilter(value.district);goToPage(1);setFiltersOpen(false);};
  const clearFilters = () => {updateSearch('');applyFilters(defaultAdvancedFilters());};
  const applySnapshot = useCallback((snapshot: DiscoveryCache) => {
    setEvents(snapshot.events); setPlatformCounts(snapshot.platformCounts); setGeneratedAt(snapshot.generatedAt); setConnected(snapshot.connected);
  },[]);
  const load = useCallback(async (forceRefresh = false) => {
    if (!forceRefresh && discoveryCache && !isDiscoveryRefreshing()) {applySnapshot(discoveryCache);setLoading(false);return;}
    setLoading(true);setError('');
    try {const snapshot=await refreshFixedDiscoverySnapshot();setFailedUrls(new Set());applySnapshot(snapshot);}
    catch (cause) {setError(cause instanceof Error ? cause.message : 'Unable to load hackathons.');}
    finally {setLoading(isDiscoveryRefreshing());}
  },[applySnapshot]);
  useEffect(()=>{
    const refresh=()=>{if(!isDiscoveryRefreshing()) void load(true);};
    const updated=()=>{if(discoveryCache){setFailedUrls(new Set());applySnapshot(discoveryCache);}};
    const live=()=>{const snapshot=getLiveDiscoverySnapshot();if(snapshot)applySnapshot(snapshot);};
    const state=()=>{const busy=isDiscoveryRefreshing();setLoading(busy);setProgress(discoveryProgress);if(busy)setError('');};
    const failed=()=>{setError(discoveryRefreshError);if(discoveryCache)applySnapshot(discoveryCache);};
    const report=()=>setProgress(discoveryProgress);
    const listeners: Array<[string,()=>void]> = [['refresh-discovery',refresh],['discovery-snapshot-updated',updated],['discovery-live-update',live],['discovery-refresh-state',state],['discovery-refresh-failed',failed],['discovery-progress',report]];
    for(const [name,handler] of listeners)window.addEventListener(name,handler);
    live();void load();
    return ()=>{for(const [name,handler] of listeners)window.removeEventListener(name,handler);};
  },[load,applySnapshot]);
  const districtOptions = useMemo(() => { const matches = new Map<string, DistrictMatch>(); for (const event of events) { const result = resolveDistrict(locationTag(event)); if (result.status === 'matched') matches.set(districtKey(result), result); } return [...matches.entries()].sort(([, a], [, b]) => `${a.district}, ${a.state}`.localeCompare(`${b.district}, ${b.state}`)); }, [events]);
  const filtered = useMemo(() => deduplicateEvents(events).filter(event => { const location = locationTag(event); const district = resolveDistrict(location); const districtText = district.status === 'matched' ? `${district.district} ${district.state}` : ''; const phrase = `${event.title} ${sourcePlatforms(event).join(' ')} ${location} ${districtText} ${(event.tags || []).join(' ')}`.toLowerCase(); if (search.trim() && !phrase.includes(search.trim().toLowerCase())) return false; if (platform !== 'All platforms' && !sourcePlatforms(event).some(p=>p.toLowerCase()===platform.toLowerCase())) return false; if (mode === 'Online' && normalizedMode(event.mode) !== 'Online') return false; if (mode === 'On-campus' && normalizedMode(event.mode) !== 'On-campus') return false; if (mode === 'Hybrid' && normalizedMode(event.mode) !== 'Hybrid') return false; return (districtFilter.startsWith('location:') ? location.toLowerCase()===districtFilter.slice(9) : matchesDistrictFilter(location, districtFilter)) && matchesAdvanced(event,advanced); }), [districtFilter, events, mode, platform, search,advanced]);
  // Stable partition after filters, before pagination. Never drop events or alter totals.
  const ordered = useMemo(()=>{
    if(advanced.sort!=='Default') return sortEvents(filtered,advanced.sort);
    const withPoster: Hackathon[] = [], withoutPoster: Hackathon[] = [];
    for(const event of filtered) {
      (posterCandidates(event).some(url=>!failedUrls.has(url))?withPoster:withoutPoster).push(event);
    }
    return [...withPoster,...withoutPoster];
  },[filtered,failedUrls,advanced.sort]);
  const pageCount = Math.max(1, Math.ceil(ordered.length / EVENTS_PER_PAGE));
  const currentPage = Math.min(page, pageCount);
  useEffect(() => { if (page > pageCount) goToPage(pageCount); }, [page, pageCount]);
  const pageEvents = ordered.slice((currentPage - 1) * EVENTS_PER_PAGE, currentPage * EVENTS_PER_PAGE);
  const countsLabel = platforms.map(name => `${name}: ${platformCounts[name.toLowerCase()] || 0}`).join(' · ');
  return <div className="discovery-page"><section className="discovery-toolbar panel"><div className="discovery-intro"><div className={`connection-pill ${connected ? 'connected' : connected === false ? 'disconnected' : 'checking'}`}>{connected ? <Wifi size={14}/> : <WifiOff size={14}/>} {connected ? 'Scraper connected' : connected === false ? 'Scraper unavailable' : 'Checking scraper'}</div><p>Live opportunities aggregated from public hackathon listings. Discovery does not confirm student registration.</p></div><div className="discovery-control-row"><label className="discovery-search"><Search size={15}/><input aria-label="Search hackathons" value={search} onChange={event => updateSearch(event.target.value)} placeholder="Search hackathons"/></label><button type="button" className="button-secondary discovery-sort" onClick={()=>setFiltersOpen(true)}><ArrowDownWideNarrow size={16}/> Sort</button><LayoutPicker value={layout} onChange={changeLayout}/><button className="button-secondary refresh-button" onClick={() => {if(!isDiscoveryRefreshing())void load(true);}} disabled={loading}><RefreshCw size={15} className={loading ? 'spin' : ''}/>{loading ? 'Refreshing…' : 'Refresh'}</button></div>
    {filtersOpen && <AdvancedFilters initial={advanced} platforms={platforms} districts={[...districtOptions.map(([key,district])=>({value:key,label:district.district+', '+district.state})),...Array.from(new Set(events.map(locationTag).filter(location=>location && resolveDistrict(location).status!=='matched'))).sort().map(location=>({value:'location:'+location.toLowerCase(),label:location}))]} onClose={()=>setFiltersOpen(false)} onApply={applyFilters}/>}
    <div className="discovery-meta"><span>{loading && events.length === 0 ? 'Loading events…' : `${filtered.length} of ${events.length} events · page ${currentPage} of ${pageCount}`}</span>{generatedAt && <span>Updated {formatDate(generatedAt)}</span>}</div></section>
    {error && <div className="discovery-alert" role="alert"><WifiOff size={17}/><div><strong>Live discovery could not be loaded</strong><p>{error}</p>{events.length>0 && <small>Previously loaded results are retained.</small>}</div><button className="button-secondary" onClick={() => void load(true)} disabled={loading}>Retry</button></div>}
    {shouldShowDiscoverySkeleton(loading,events.length) && <DiscoverySkeleton layout={layout} progress={progress}/>}
    {!error && !loading && events.length === 0 && <section className="panel discovery-empty"><CalendarDays size={23}/><strong>The scraper returned no upcoming events</strong><span>The service is responding, but its current source fetches did not produce active event listings. Try refreshing later.</span>{countsLabel && <small>Source counts: {countsLabel}</small>}</section>}
    {!error && events.length > 0 && !loading && filtered.length === 0 && <section className="panel discovery-empty"><Search size={22}/><strong>No events match these filters</strong><span>Change or clear the search and filters to see more results.</span><button className="button-secondary" onClick={clearFilters}>Clear filters</button></section>}
    {pageEvents.length > 0 && <><div className={"event-grid "+(layout==="list"?"list-view":"")}>{pageEvents.map((event, index) => <EventCard key={event.id || event.url || `${event.title}-${(currentPage - 1) * EVENTS_PER_PAGE + index}`} event={event} onViewDetails={onViewDetails} failedUrls={failedUrls} onPosterError={markPosterFailed}/>)}</div>{pageCount > 1 && <nav className="discovery-pagination" aria-label="Hackathon result pages"><button className="button-secondary" onClick={() => goToPage(currentPage - 1)} disabled={currentPage === 1}>Previous</button><span>Page {currentPage} of {pageCount}</span><button className="button-secondary" onClick={() => goToPage(currentPage + 1)} disabled={currentPage === pageCount}>Next</button></nav>}</>}
    {events.length > 0 && !loading && <div className="discovery-footer"><span>Platform coverage (events can appear on multiple sources): {countsLabel || 'not reported'}</span><span>·</span><span>The upstream does not expose per-platform fetch errors; a zero count may mean no matching listings or a source fetch that yielded no results.</span><span>·</span><span>Verify listing details at the event page.</span></div>}</div>;
}
