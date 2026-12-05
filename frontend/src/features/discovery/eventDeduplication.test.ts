import { describe, expect, it } from 'vitest';
import { deduplicateEvents, normalizedEventName } from './DiscoveryPage';
const event=(id:string,platform:string,title:string,start_date:string|null,end_date:string|null)=>({id,platform,title,start_date,end_date,mode:'hybrid',url:'https://example.org/'+id});
describe('cross-platform event normalization',()=>{
  it('merges Hacksprint across three sources with timezone and missing-date differences',()=>{
    const a=event('a','devnovate','Hacksprint 3.0','2027-02-05','2027-02-06');
    const b=event('b','devfolio','HackSprint 3.0','2027-02-04T18:30:00Z','2027-02-05T18:30:00Z');
    const c=event('c','unstop','HACKSPRINT 3.0',null,'2027-02-06');
    const result=deduplicateEvents([a,b,c]);
    expect(result).toHaveLength(1);
    expect(result[0].source_platforms).toEqual(['devnovate','devfolio','unstop']);
    expect(result[0].source_ids).toEqual(['a','b','c']);
    expect(deduplicateEvents(result)).toEqual(result);
  });
  it('handles a one-day source date discrepancy',()=>{
    expect(deduplicateEvents([event('a','devnovate','Hacksprint 3.0','2027-02-05','2027-02-06'),event('b','devfolio','Hack Sprint 3.0','2027-02-04','2027-02-05')])).toHaveLength(1);
  });
  it('preserves distinct editions and clearly different event dates',()=>{
    expect(deduplicateEvents([event('a','unstop','Hacksprint 3.0','2027-02-05','2027-02-06'),event('b','devfolio','Hacksprint 3.0','2027-05-05','2027-05-06'),event('c','devnovate','Hacksprint 4.0','2027-02-05','2027-02-06')])).toHaveLength(3);
    expect(normalizedEventName('Hack Sprint-3.0')).toBe('hacksprint30');
  });
});
