import { useState } from 'react';

export function fallbackPoster(eventKey: string): string {
  let hash = 2166136261;
  for (let i = 0; i < eventKey.length; i++) {
    hash = Math.imul(hash ^ eventKey.charCodeAt(i), 16777619);
  }
  const number = String((hash >>> 0) % 17 + 1).padStart(2, '0');
  return import.meta.env.BASE_URL + 'fallback-posters/poster-' + number + '.webp';
}

export function FallbackPoster({ eventKey, className }: { eventKey: string; className?: string }) {
  const src = fallbackPoster(eventKey);
  const [failed, setFailed] = useState<string>();
  if (failed === src) return <div className={className}>Illustrative image unavailable</div>;
  return <img className={className} style={{ display: 'block', width: '100%', aspectRatio: '16 / 9', height: 'auto', objectFit: 'cover', objectPosition: 'center' }} src={src} alt="Illustrative hackathon image (not official poster)" loading="lazy" onError={() => setFailed(src)} />;
}
