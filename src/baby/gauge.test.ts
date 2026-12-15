import { describe, expect, it } from 'vitest';
import { gaugeAt } from './ui.js';

describe('gaugeAt', () => {
  it('places the value and its target band along the scale', () => {
    expect(gaugeAt({ v: 11, lo: 10, hi: 12, min: 8, max: 14 })).toEqual({ at: 50, from: expect.closeTo(33.3, 0), to: expect.closeTo(66.7, 0) });
  });
  it('keeps values off the scale at its ends', () => {
    expect(gaugeAt({ v: 30, lo: 10, hi: 12, min: 8, max: 14 }).at).toBe(100);
    expect(gaugeAt({ v: 2, lo: 10, hi: 12, min: 8, max: 14 }).at).toBe(0);
  });
});
