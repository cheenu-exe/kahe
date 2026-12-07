import { ALL_DISTRICTS } from './districts';

export const defaultAdvancedFilters = () => ({platform:'All platforms',mode:'All modes',district:ALL_DISTRICTS,status:'Any Status',fee:'Any Fee',deadline:'Any Deadline',dates:'Any Event Date',team:'Any Team Size',eligibility:'Any Eligibility',prize:'Any Prize Pool',sort:'Default'});
export type AdvancedValues = ReturnType<typeof defaultAdvancedFilters>;
type FilterEvent = {title:string;start_date?:string|null;registration_start?:string|null;registration_end?:string|null;registration_fee?:string|number|null;team_size?:string|null;min_team_size?:number|null;max_team_size?:number|null;eligibility?:string|null;prize_pool?:{total_prize_pool:number|null}|string|null;prize_pool_text?:string|null;created_at?:string|null;added_at?:string|null};
const day = (value?:string|null) => {if(!value)return null;const d=new Date(value.length===10?value+'T00:00:00':value);if(!Number.isFinite(d.getTime()))return null;return new Date(d.getFullYear(),d.getMonth(),d.getDate()).getTime();};
const plusDays=(time:number,n:number)=>{const d=new Date(time);d.setDate(d.getDate()+n);return d.getTime();};
export function inrPrize(e:FilterEvent):number|null {
  const raw=e.prize_pool_text || (typeof e.prize_pool==='string'?e.prize_pool:'');
  if(/[$€£]|\b(?:USD|EUR|GBP|CAD|AUD|SGD|AED)\b/i.test(raw))return null;
  // The existing scraper's structured total is explicitly INR-only.
  if(typeof e.prize_pool==='object' && e.prize_pool && typeof e.prize_pool.total_prize_pool==='number' && Number.isFinite(e.prize_pool.total_prize_pool) && e.prize_pool.total_prize_pool>=0)return e.prize_pool.total_prize_pool;
  const m=raw.trim().match(/^(?:total\s+prize\s+pool\s*[:\-]?\s*)?(?:₹|INR\s*|Rs\.?\s*)([\d,]+(?:\.\d+)?)\s*(lakh|lac|crore|k)?(?:\s*(?:only))?$/i);
  if(!m)return null;const n=Number(m[1].replace(/,/g,''));const factor=({lakh:100000,lac:100000,crore:10000000,k:1000} as Record<string,number>)[(m[2]||'').toLowerCase()]||1;return Number.isFinite(n)?n*factor:null;
}
export function teamRange(e:FilterEvent):[number,number]|null {
  const min=e.min_team_size,max=e.max_team_size;
  if(typeof min==='number' && typeof max==='number' && min>=1 && max>=min)return [min,max];
  const s=(e.team_size||'').trim().toLowerCase();
  if(/^(individual|solo|individual participation)$/.test(s))return [1,1];
  const m=s.match(/^(?:team\s+(?:size|of)\s*:?\s*)?(\d+)\s*(?:(?:-|–|to)\s*(\d+))?\s*(?:members?|participants?|people|students?)?$/);
  if(!m)return null;const a=Number(m[1]),b=Number(m[2]||m[1]);return a>=1&&b>=a?[a,b]:null;
}
function feeStatus(value:FilterEvent['registration_fee']) {
  if(typeof value==='number' && Number.isFinite(value)&&value>=0)return value===0?'Free':'Paid';
  const s=String(value??'').trim();if(/^(free|no (?:entry|registration) fee|zero|(?:₹|INR\s*|Rs\.?\s*)?0(?:\.0+)?)$/i.test(s))return 'Free';
  if(/^paid$/i.test(s)||/^(?:₹|INR\s*|Rs\.?\s*|[$€£])?\s*[1-9][\d,]*(?:\.\d+)?$/.test(s))return 'Paid';return null;
}
export function matchesAdvanced(e:FilterEvent,f:AdvancedValues,now=new Date()) {
  const today=new Date(now.getFullYear(),now.getMonth(),now.getDate()).getTime(), close=day(e.registration_end),open=day(e.registration_start),date=day(e.start_date);
  const status=close!==null&&close<today?'Registration Closed':open!==null&&open>today?'Registration Upcoming':open!==null&&close!==null&&open<=today&&close>=today?'Registration Open':null;
  if(f.status!=='Any Status'&&f.status!==status)return false;
  if(f.fee!=='Any Fee'&&f.fee!==feeStatus(e.registration_fee))return false;
  if(f.deadline!=='Any Deadline'){const days=f.deadline==='Today'?0:Number(f.deadline.match(/\d+/)?.[0]);if(close===null||close<today||close>plusDays(today,days))return false;}
  if(f.dates!=='Any Event Date'){
    if(date===null)return false;
    const month=new Date(now.getFullYear(),now.getMonth(),1).getTime(),next=new Date(now.getFullYear(),now.getMonth()+1,1).getTime(),after=new Date(now.getFullYear(),now.getMonth()+2,1).getTime();
    const monday=plusDays(today,-((now.getDay()+6)%7));
    if(f.dates==='This Week'&&(date<monday||date>=plusDays(monday,7)))return false;
    if(f.dates==='This Month'&&(date<month||date>=next))return false;
    if(f.dates==='Next Month'&&(date<next||date>=after))return false;
    if(f.dates==='Upcoming Events'&&date<today)return false;
  }
  if(f.team!=='Any Team Size'){const range=teamRange(e),n=f.team==='Individual'?1:Number(f.team[0]);if(!range||(n===5?range[1]<5:n<range[0]||n>range[1]))return false;}
  if(f.eligibility!=='Any Eligibility'){
    const raw=(e.eligibility||'').trim().toLowerCase();
    // Conservative matching: do not infer eligibility from title or description.
    const patterns:Record<string,RegExp>={'School Students':/^(?:school|high school) students?$/,'College Students':/^(?:college|university) students?$/,'Undergraduate Students':/^(?:undergraduate(?: students?)?|ug students?)$/,'Postgraduate Students':/^(?:postgraduate(?: students?)?|pg students?)$/,'Open to All':/^(?:open to all|everyone|all participants)$/};
    if(!patterns[f.eligibility]?.test(raw))return false;
  }
  if(f.prize!=='Any Prize Pool'){
    const p=inrPrize(e);if(p===null)return false;
    if(f.prize==='Below ₹10,000'&&p>=10000)return false;
    if(f.prize==='₹10,000 – ₹50,000'&&(p<10000||p>50000))return false;
    if(f.prize==='₹50,000 – ₹1,00,000'&&(p<50000||p>100000))return false;
    if(f.prize==='Above ₹1,00,000'&&p<=100000)return false;
  }
  return true;
}
export function sortEvents<T extends FilterEvent>(events:T[],sort:string):T[]{
  const compare=(a:number|null,b:number|null,desc=false)=>a===null?b===null?0:1:b===null?-1:desc?b-a:a-b;
  return [...events].sort((a,b)=>{
    if(sort==='Registration Deadline — Earliest First')return compare(day(a.registration_end),day(b.registration_end));
    if(sort==='Event Date — Earliest First')return compare(day(a.start_date),day(b.start_date));
    if(sort==='Recently Added')return compare(day(a.added_at||a.created_at),day(b.added_at||b.created_at),true);
    if(sort==='Prize Pool — Highest First')return compare(inrPrize(a),inrPrize(b),true);
    if(sort==='Prize Pool — Lowest First')return compare(inrPrize(a),inrPrize(b));
    if(sort==='Event Name — A to Z')return a.title.localeCompare(b.title);
    if(sort==='Event Name — Z to A')return b.title.localeCompare(a.title);
    return 0;
  });
}
