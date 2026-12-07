const posters = Array.from({length: 17}, (_, i) => `/fallback-posters/poster-${String(i + 1).padStart(2, '0')}.webp`);

export function fallbackPosterCandidates(title?: string): string[] {
  const key = (title || '').normalize('NFKD').toLowerCase().replace(/[^a-z0-9]/g, '');
  let hash = 2166136261;
  for (const char of key) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  const start = (hash >>> 0) % posters.length;
  return [...posters.slice(start), ...posters.slice(0, start)];
}

export function isFallbackPoster(url: string): boolean {
  return posters.includes(url);
}
