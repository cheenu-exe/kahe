import { describe, expect, it } from 'vitest';
import { shouldShowDiscoverySkeleton } from './DiscoverySkeleton';

describe('discovery loading presentation', () => {
  it('shows skeletons only during initial fetch without events', () => expect(shouldShowDiscoverySkeleton(true,0)).toBe(true));
  it('keeps existing events during refresh', () => expect(shouldShowDiscoverySkeleton(true,12)).toBe(false));
  it('removes skeletons after successful fetching', () => expect(shouldShowDiscoverySkeleton(false,12)).toBe(false));
  it('removes skeletons after empty or failed fetching', () => expect(shouldShowDiscoverySkeleton(false,0)).toBe(false));
});
