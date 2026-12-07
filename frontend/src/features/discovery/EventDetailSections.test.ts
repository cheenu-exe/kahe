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

it('keeps theme introductions and closing prose out of the cards', () => {
  const result = parseDescription('Themes\nThis edition features nine exciting themes, including two newly introduced domains, empowering participants to innovate across multiple fronts:\nWeb3 & Blockchain\nDefence Systems\nHealthcare\nFinTech\nCybersecurity\nEduTech\nGame Development\nAR/VR\nLogistics\nParticipants may also explore Open Innovation, submitting any hardware or software solution that pushes boundaries.');
  expect(result.groups.Themes).toEqual(['Web3 & Blockchain','Defence Systems','Healthcare','FinTech','Cybersecurity','EduTech','Game Development','AR/VR','Logistics']);
  expect(result.groups['Theme context']).toHaveLength(2);
});
it('retains a genuine theme description', () => {
  expect(parseDescription('Themes\nHealthcare: Build tools for patient care.').groups.Themes).toEqual(['Healthcare: Build tools for patient care.']);
});
