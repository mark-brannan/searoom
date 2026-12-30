// The presets gallery and the fact record's progressive disclosure (#103).
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { IntlProvider } from 'react-intl';
import type { ReactNode } from 'react';
import { PresetThumb } from './PresetThumb';
import { Presets } from './Presets';
import { FactControls } from './FactControls';
import { catalogs } from '../i18n';
import { PRESETS } from '../data/presets';
import { evaluateSignalsIn } from '../engine/evaluate';
import { selectHull } from 'nav-wright';
import { placeLights } from '../render/navWright';
import { lights } from '../data/colregs';
import { useApp } from '../state/store';

const html = (n: ReactNode) =>
  renderToStaticMarkup(
    <IntlProvider locale="en" messages={catalogs.en} defaultLocale="en">
      {n}
    </IntlProvider>,
  );

// each Glow has one white core; the hull drawings use no pure white
const glows = (markup: string) =>
  (markup.match(/fill="#ffffff" opacity="0.85"/g) ?? []).length;

describe('presets gallery', () => {
  for (const p of PRESETS) {
    it(`${p.id}: the thumbnail carries every light of her first display`, () => {
      const display = evaluateSignalsIn('intl', p.facts).displays[0]!;
      const placed = placeLights(
        display.lights,
        selectHull(p.facts).spec,
        p.facts,
        lights,
      );
      const markup = html(<PresetThumb facts={p.facts} jurisdiction="intl" />);
      expect(markup).toContain('preset-thumb');
      expect(placed.length).toBeGreaterThan(0);
      expect(glows(markup)).toBe(placed.length);
      // and every light's disc sits inside the frame; its halo may fade out
      const top = Number(/viewBox="[^ ]+ ([^ ]+)/.exec(markup)![1]);
      for (const [, cy] of markup.matchAll(/cy="([^"]+)" r="11"/g)) {
        expect(Number(cy) - 11).toBeGreaterThanOrEqual(top);
      }
    });
  }

  it('every preset is a card with its thumbnail and name', () => {
    const markup = html(<Presets />);
    expect(markup.match(/class="preset-card/g)).toHaveLength(PRESETS.length);
    expect(markup).toContain('12 m sloop');
  });

  it('is one radio group with a single tab stop, so arrows can move through it', () => {
    const markup = html(<Presets />);
    expect(markup).toContain('role="radiogroup"');
    expect(markup.match(/role="radio"/g)).toHaveLength(PRESETS.length);
    expect(markup.match(/tabindex="0"/g)).toHaveLength(1);
  });
});

describe('fact controls', () => {
  it('hides the rarer activities under "More activities"', () => {
    const markup = html(<FactControls />);
    expect(markup).toContain('More activities');
    expect(markup).toMatch(/<details class="more-activities"(?![^>]*open)/);
  });

  it('opens "More activities" by itself for one of the rarer activities', () => {
    // server rendering reads the store's initial snapshot, not its live one
    const snapshot = useApp.getInitialState();
    const before = snapshot.state;
    Object.assign(snapshot, {
      state: {
        ...before,
        facts: { ...before.facts, 'fact:activity': 'activity:pushing' },
      },
    });
    try {
      const markup = html(<FactControls />);
      expect(markup).toMatch(/<details class="more-activities"[^>]*open/);
      expect(markup).toContain('name="activity-more"');
    } finally {
      Object.assign(snapshot, { state: before });
    }
  });

  it('offers a seaplane under the special cases of a power-driven vessel only (Rule 31)', () => {
    const snapshot = useApp.getInitialState();
    const before = snapshot.state;
    const withPropulsion = (p: string) =>
      Object.assign(snapshot, {
        state: { ...before, facts: { ...before.facts, 'fact:propulsion': p } },
      });
    try {
      withPropulsion('propulsion:power');
      expect(html(<FactControls />)).toContain(catalogs.en['fact.seaplane']);
      withPropulsion('propulsion:sail');
      expect(html(<FactControls />)).not.toContain(catalogs.en['fact.seaplane']);
    } finally {
      Object.assign(snapshot, { state: before });
    }
  });

  it('carries no jurisdiction or day/night row (settings owns both)', () => {
    const markup = html(<FactControls />);
    expect(markup).not.toContain(
      `<span class="fact-label">${catalogs.en['sandbox.jurisdiction.label']}</span>`,
    );
    expect(markup).not.toContain('name="daynight"');
  });
});
