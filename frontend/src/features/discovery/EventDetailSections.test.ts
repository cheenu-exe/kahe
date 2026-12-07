import { describe, expect, it } from 'vitest';
import { parseDescription, httpUrl } from './EventDetailSections';
describe('event details presentation', () => {
  it('separates themes, prizes and benefits without inventing content', () => {
    const result = parseDescription('About the Event\nBuild a project\nThemes\nBlockchain\nHealthcare\nPrize Distribution\nFirst Prize: ₹10,000\nParticipant Benefits\nCertificates', ['Blockchain']);
    expect(result.groups.Themes).toEqual(['Blockchain','Healthcare']);
    expect(result.prizes).toEqual([{label:'First Prize',amount:'₹10,000'}]);
    expect(result.groups['What Participants Will Receive']).toEqual(['Certificates']);
  });
  it('keeps empty data empty and rejects unsafe URLs', () => {
    expect(parseDescription()).toEqual({groups:{},prizes:[],resources:[]});
    expect(httpUrl('javascript:alert(1)')).toBeNull();
  });
});
