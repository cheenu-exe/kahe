import { useState } from 'react';

type PosterEvent = { id?: string; title?: string; poster_url?: string | null; banner_url?: string | null; poster_urls?: string[] };

const palettes = [
  ['#102033','#43d9bd'], ['#172554','#93c5fd'], ['#291843','#c4b5fd'],
  ['#102d26','#86efac'], ['#39251a','#fdba74'], ['#321d35','#f9a8d4'],
  ['#162b3a','#67e8f9'], ['#25283b','#fde68a']
];

export function fallbackPoster(event: PosterEvent): string {
  const key = (event.title || event.id || 'hackathon').normalize('NFKC').trim().toLowerCase();
  let hash = 2166136261;
  for (const ch of key) hash = Math.imul(hash ^ ch.charCodeAt(0), 16777619);
  const index = (hash >>> 0) % palettes.length;
  const [background, accent] = palettes[index];
  const motifs = [
    '<path d="M345 115 220 225l125 110m110-220 125 110-125 110M430 88l-60 274"/>',
    '<rect x="205" y="105" width="390" height="240" rx="18"/><path d="M205 150h390M240 185l65 48-65 48m90 0h140"/>',
    '<path d="M400 75 565 170v110L400 375 235 280V170zM400 75v300M235 170l165 95 165-95M235 280l165-95 165 95"/>',
    '<circle cx="400" cy="225" r="140"/><ellipse cx="400" cy="225" rx="65" ry="140"/><path d="M260 225h280M282 155h236M282 295h236"/>',
    '<rect x="290" y="115" width="220" height="220" rx="24"/><rect x="350" y="175" width="100" height="100" rx="8"/><path d="M330 70v45m70-45v45m70-45v45M330 335v45m70-45v45m70-45v45M245 155h45m-45 70h45m-45 70h45m220-140h45m-45 70h45m-45 70h45"/>',
    '<path d="M220 330 320 140l100 190 100-190 60 110"/><circle cx="320" cy="140" r="18"/><circle cx="420" cy="330" r="18"/><circle cx="520" cy="140" r="18"/>',
    '<path d="M250 300h300M280 300V190h55v110m45 0V125h55v175m45 0V80h55v220"/><path d="M250 335h300"/>',
    '<circle cx="400" cy="225" r="110"/><circle cx="400" cy="225" r="45"/><path d="M400 75v105m0 90v105M250 225h105m90 0h105M294 119l74 74m64 64 74 74M294 331l74-74m64-64 74-74"/>'
  ];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="450" viewBox="0 0 800 450"><defs><pattern id="g" width="40" height="40" patternUnits="userSpaceOnUse"><path d="M40 0H0V40" fill="none" stroke="${accent}" stroke-opacity=".09"/></pattern><radialGradient id="r"><stop stop-color="${accent}" stop-opacity=".17"/><stop offset="1" stop-color="${background}" stop-opacity="0"/></radialGradient></defs><rect width="800" height="450" fill="${background}"/><rect width="800" height="450" fill="url(#g)"/><ellipse cx="400" cy="225" rx="380" ry="250" fill="url(#r)"/><g fill="none" stroke="${accent}" stroke-width="8" stroke-linecap="round" stroke-linejoin="round">${motifs[index]}</g></svg>`;
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}

export function EventPoster({event, failedUrls, onPosterError, fullSize = false}: {event: PosterEvent; failedUrls?: ReadonlySet<string>; onPosterError?: (url: string) => void; fullSize?: boolean}) {
  const [localFailures, setLocalFailures] = useState<ReadonlySet<string>>(() => new Set());
  const candidates = [...new Set([event.poster_url, event.banner_url, ...(event.poster_urls || [])].flatMap(raw => {
    try { const url = new URL(raw || ''); return url.protocol === 'https:' || url.protocol === 'http:' ? [url.href] : []; } catch { return []; }
  }))];
  const original = candidates.find(url => !localFailures.has(url) && !failedUrls?.has(url));
  return <img className="event-poster" src={original || fallbackPoster(event)} alt={original ? (event.title || 'Hackathon') + ' event poster' : 'Illustrative hackathon image (official poster unavailable)'} loading="lazy" referrerPolicy="no-referrer" style={fullSize ? {width:'100%', height:'auto', maxHeight:'none', objectFit:'contain', display:'block'} : {width:'100%', aspectRatio:'16 / 9', objectFit: original ? 'contain' : 'cover', display:'block'}} onError={original ? () => { if (onPosterError) onPosterError(original); else setLocalFailures(old => new Set([...old, original])); } : undefined}/>;
}
