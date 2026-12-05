import { describe, expect, it } from 'vitest';
import { deduplicateEvents, normalizedEventName } from './DiscoveryPage';
const event=(id:string,platform:string,title:string,start_date:string|null,end_date:string|null)=>({id,platform,title,start_date,end_date,mode:'hybrid',url:'https://example.org/'+id});
describe('strict normalized-name discovery deduplication',()=>{
  it('merges three sources even with contradictory dates and modes',()=>{
    const a=event('a','devnovate','Hacksprint 3.0','2027-02-05','2027-02-06');
    const b=event('b','devfolio','HackSprint 3.0','2027-01-01','2027-02-06');
    const c=event('c','unstop','HACKSPRINT 3.0',null,'2027-02-06');
    const result=deduplicateEvents([a,b,c]);
    expect(result).toHaveLength(1);
    expect(result[0].source_platforms).toEqual(['devnovate','devfolio','unstop']);
    expect(result[0].source_ids).toEqual(['a','b','c']);
    expect(result[0].source_links).toHaveLength(3);
    expect(deduplicateEvents(result)).toEqual(result);
    expect(deduplicateEvents([a,...deduplicateEvents([b,c])])).toHaveLength(1);
  });
  it('keeps differently named editions separate',()=>{
    expect(deduplicateEvents([event('a','unstop','Hacksprint 3.0',null,null),event('b','devfolio','Hacksprint 4.0',null,null)])).toHaveLength(2);
    expect(normalizedEventName('Hack Sprint-3.0')).toBe('hacksprint30');
  });
});

it('merges letter O and digit zero in numeric edition suffixes',()=>{
  const result=deduplicateEvents([event('a','devnovate','Hacksprint 3.O',null,null),event('b','devfolio','Hacksprint 3.0',null,null),event('c','unstop','Hacksprint 3.０',null,null)]);
  expect(result).toHaveLength(1);
  expect(result[0].source_links).toHaveLength(3);
  expect(normalizedEventName('Code')).not.toBe(normalizedEventName('C0de'));
});
