export function BrandMark({ compact = false }: { compact?: boolean }) {
  return <div className={`brand ${compact ? 'brand-compact' : ''}`}><img src="/kahe-logo.svg" alt="KAHE institution logo" width={compact ? 42 : 160} height={compact ? 42 : 156} style={{ display: 'block', flexShrink: 0, maxWidth: '100%', objectFit: 'contain' }}/><div><strong>{compact ? 'KAHE Portal' : 'Hackathon Portal'}</strong><span>KAHE · PARTICIPATION</span></div></div>;
}
