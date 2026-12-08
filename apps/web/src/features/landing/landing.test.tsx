import { describe, expect, it } from 'vitest';
import { screen } from '@testing-library/react';
import { buildFormations, DISTRICTS, LANES, trackPosition, TRACK } from './formations';
import { chooseTier, type TierInput } from './capability';
import { LandingPage } from './LandingPage';
import { renderWithProviders } from '../../test/render';
import { fakeApi } from '../../test/fake-api';

describe('landing formations', () => {
  const f = buildFormations(3000);

  it('gives every particle a position in every formation', () => {
    for (const a of [f.districts, f.rise, f.pathway, f.sun, f.track, f.color]) {
      expect(a).toHaveLength(3000 * 3);
      expect(a.every(Number.isFinite)).toBe(true);
    }
    expect(f.seed.every((s) => s >= 0 && s < 1)).toBe(true);
  });

  it('is deterministic for a seed, so every visitor sees the same composition', () => {
    expect(buildFormations(500, 7).sun).toEqual(buildFormations(500, 7).sun);
    expect(buildFormations(500, 7).sun).not.toEqual(buildFormations(500, 8).sun);
  });

  it('keeps runners inside the eight lanes', () => {
    for (let i = 0; i < f.count; i++) {
      const lane = f.track[i * 3]!;
      expect(lane).toBeGreaterThan(-0.5);
      expect(lane).toBeLessThan(LANES);
      const p = trackPosition(lane, f.track[i * 3 + 1]!, f.track[i * 3 + 2]!, 12);
      const outer = TRACK.radiusX + LANES * TRACK.laneWidth;
      expect(Math.abs(p.x)).toBeLessThanOrEqual(outer);
    }
  });

  it('draws seventy-five district clusters', () => {
    expect(DISTRICTS).toBe(75);
  });
});

describe('motion tier', () => {
  const desktop: TierInput = { reducedMotion: false, webgl: true, saveData: false, cores: 8, memoryGb: 8, width: 1440 };

  it('gives capable desktops the full scene', () => expect(chooseTier(desktop)).toBe('full'));
  it('gives phones and modest machines the lite scene', () => {
    expect(chooseTier({ ...desktop, width: 390 })).toBe('lite');
    expect(chooseTier({ ...desktop, cores: 4 })).toBe('lite');
    expect(chooseTier({ ...desktop, memoryGb: 2 })).toBe('lite');
  });
  it('shows a still poster for reduced motion, no WebGL or data saver', () => {
    expect(chooseTier({ ...desktop, reducedMotion: true })).toBe('static');
    expect(chooseTier({ ...desktop, webgl: false })).toBe('static');
    expect(chooseTier({ ...desktop, saveData: true })).toBe('static');
  });
});

describe('LandingPage', () => {
  it('tells the whole story as text, with a way into the console', async () => {
    const api = fakeApi({});
    renderWithProviders(<LandingPage />, { client: api.client });
    expect(screen.getByRole('heading', { level: 1, name: 'Every rise, measured.' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: '75 districts. One live picture.' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Built for every hand that shapes an athlete.' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Enter the console' })).toHaveAttribute('href', '/sign-in');
    expect(screen.getAllByRole('link', { name: /Sign in/ })[0]).toHaveAttribute('href', '/sign-in');
  });
});
