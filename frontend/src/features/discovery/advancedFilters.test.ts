import {describe,it,expect} from 'vitest';
import {defaultAdvancedFilters,matchesAdvanced,inrPrize,teamRange,sortEvents} from './advancedFilters';
describe('advanced discovery filters',()=>{
const f=defaultAdvancedFilters();
it('does not classify unknown dates or fees as open or free',()=>{expect(matchesAdvanced({title:'x'},{...f,status:'Registration Open'})).toBe(false);expect(matchesAdvanced({title:'x'},{...f,fee:'Free'})).toBe(false);});
it('matches actual team ranges',()=>{expect(teamRange({title:'x',team_size:'2–4 members'})).toEqual([2,4]);expect(matchesAdvanced({title:'x',team_size:'2–4 members'},{...f,team:'3 Members'})).toBe(true);});
it('rejects foreign or ambiguous prize amounts',()=>{expect(inrPrize({title:'x',prize_pool_text:'USD 1000'})).toBeNull();expect(inrPrize({title:'x',prize_pool_text:'₹1 lakh'})).toBe(100000);});
it('puts unknown prizes last for both sorts',()=>{const events=[{title:'unknown'},{title:'known',prize_pool_text:'₹1000'}];expect(sortEvents(events,'Prize Pool — Lowest First')[0].title).toBe('known');expect(sortEvents(events,'Prize Pool — Highest First')[0].title).toBe('known');});
it('combines filters',()=>{expect(matchesAdvanced({title:'x',team_size:'2–4',eligibility:'College Students'},{...f,team:'3 Members',eligibility:'College Students'})).toBe(true);});
});
