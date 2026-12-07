import { describe, expect, it } from 'vitest';
import { descriptionHeight } from './ExpandableDescription';

describe('About the Event preview height', () => {
  it('leaves short descriptions at their natural height', () => expect(descriptionHeight(100, 400, false)).toBe(100));
  it('limits long descriptions to the responsive preview height', () => expect(descriptionHeight(1000, 400, false)).toBe(400));
  it('expands to the complete measured content height', () => expect(descriptionHeight(1000, 400, true)).toBe(1000));
  it('recalculates the preview when the screen changes', () => expect(descriptionHeight(1000, 240, false)).toBe(240));
});
