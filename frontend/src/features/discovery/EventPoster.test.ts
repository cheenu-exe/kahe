import { describe, expect, it } from 'vitest';
import { fallbackPoster } from './EventPoster';

describe('fallback posters', () => {
  it('keeps the same illustration for the same title across views', () => {
    expect(fallbackPoster({title:'Innerve 11',id:'a'})).toBe(fallbackPoster({title:'Innerve 11',id:'b'}));
  });
  it('provides multiple self-contained illustrations', () => {
    const values = Array.from({length:40}, (_,i)=>fallbackPoster({title:'Hackathon '+i}));
    expect(new Set(values).size).toBe(8);
    expect(values.every(value=>value.startsWith('data:image/svg+xml'))).toBe(true);
  });
});
