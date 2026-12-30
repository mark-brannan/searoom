// The Sandbox over a tow (searoom#90): the group's scene draws every vessel
// with her own display, the tow length against the data's threshold, and
// the fact controls carry the group. Server rendering, as the views test.
import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { IntlProvider } from 'react-intl';
import type { PlacedLight } from 'nav-wright';
import { Sandbox } from './Sandbox';
import { FactControls } from '../components/FactControls';
import { catalogs } from '../i18n';
import { bargeFor } from '../engine/group';
import { stateWith } from '../state/urlState';
import { useApp } from '../state/store';
import type { AppState } from '../state/urlState';

// what the Sandbox hands the 3D view, which draws client-side only
const bearingProps = vi.hoisted(
  () => [] as { placed: PlacedLight[]; facts: AppState['facts'] }[],
);
vi.mock('nav-wright/model', async (importOriginal) => ({
  ...(await importOriginal<typeof import('nav-wright/model')>()),
  BearingModelView: (props: (typeof bearingProps)[number]) => {
    bearingProps.push(props);
    return null;
  },
}));

const tug: AppState['facts'] = {
  'fact:propulsion': 'propulsion:power',
  'fact:activity': 'activity:towing',
  'fact:position': 'position:underway',
  'fact:making_way': true,
  'fact:length_m': 30,
  'fact:tow_length_m': 250,
};

function render(state: AppState, el = <Sandbox />): string {
  Object.assign(useApp.getInitialState(), { state });
  return renderToStaticMarkup(
    <IntlProvider locale="en" messages={catalogs.en} defaultLocale="en">
      {el}
    </IntlProvider>,
  );
}

describe('the Sandbox over a tow', () => {
  const group = [bargeFor(tug), bargeFor(tug)];

  it('draws the tug and both barges, each with her own lights', () => {
    const html = render(stateWith({ facts: tug, group }));
    expect(html).toContain('data-members="2"');
    expect(html).toContain('tow-profile-svg');
    expect(html).toContain('tow-plan-svg');
    // three hulls in each view: the tug and two barges astern
    expect(html.match(/data-tie="astern"/g)).toHaveLength(4);
    const lead = /data-vessel="lead">(.*?)<\/li>/.exec(html)?.[1] ?? '';
    expect(lead).toContain('3 × masthead light');
    for (const n of [1, 2]) {
      const barge = new RegExp(`data-vessel="member-${n}">(.*?)</li>`).exec(html)?.[1] ?? '';
      expect(barge).toContain('Barge');
      expect(barge).toContain('sidelights');
      expect(barge).toContain('sternlight');
      expect(barge).not.toContain('masthead');
    }
  });

  it("marks the tow length against the data's 200 m threshold", () => {
    const html = render(stateWith({ facts: tug, group }));
    expect(html).toContain('data-threshold="200"');
    expect(html).toContain('data-tow-over-threshold="true"');
  });

  it('draws no group scene for a tug with nothing in tow', () => {
    expect(render(stateWith({ facts: tug }))).not.toContain('tow-panel');
  });

  it('the controls list each barge, offer another, and tick 200 m on the tow-length slider', () => {
    const html = render(stateWith({ facts: tug, group }), <FactControls />);
    expect(html).toContain('id="member-0-len"');
    expect(html).toContain('id="member-1-len"');
    expect(html).toContain('Add a barge');
    expect(html).toMatch(/id="tow-threshold"[^>]*>.*data-threshold="200"/);
  });
});

describe('the Sandbox over a composite unit (24(b))', () => {
  // a 20 m pusher rigidly joined to a 60 m barge: lit as one 80 m vessel
  const pusher: AppState['facts'] = {
    'fact:propulsion': 'propulsion:power',
    'fact:activity': 'activity:pushing',
    'fact:position': 'position:underway',
    'fact:making_way': true,
    'fact:composite_unit': true,
    'fact:length_m': 20,
  };

  it("cites and draws her lights at the unit's heights, not the pusher's", () => {
    bearingProps.length = 0;
    const html = render(stateWith({ facts: pusher, group: [bargeFor(pusher)] }));
    const cited = [
      ...html.matchAll(/Masthead light: drawn ([\d.]+) m above the hull/gi),
    ].map((m) => Number(m[1]));
    expect(cited.sort((a, b) => a - b)).toEqual([12, 21.4]);

    const { placed, facts } = bearingProps.at(-1)!;
    const drawn = placed
      .filter((l) => l.lightId === 'light:masthead')
      .map((l) => Number(l.heightM!.toFixed(1)));
    expect(drawn.sort((a, b) => a - b)).toEqual([12, 21.4]);
    // the hull drawn stays the pusher's own
    expect(facts['fact:length_m']).toBe(20);
  });
});
