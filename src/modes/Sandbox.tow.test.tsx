// The Sandbox over a tow (searoom#90): the group's scene draws every vessel
// with her own display, the tow length against the data's threshold, and
// the fact controls carry the group. Server rendering, as the views test.
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { IntlProvider } from 'react-intl';
import { Sandbox } from './Sandbox';
import { FactControls } from '../components/FactControls';
import { catalogs } from '../i18n';
import { bargeFor } from '../engine/group';
import { stateWith } from '../state/urlState';
import { useApp } from '../state/store';
import type { AppState } from '../state/urlState';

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
