// Component tests for the Sandbox's views (the 3D model, and the arcs when
// they are a tab): each renders under the real IntlProvider. Server
// rendering, so no DOM library is needed; the 3D canvas draws client-side
// only, so for it we assert its controls render.
import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { IntlProvider } from 'react-intl';
import { Sandbox } from './Sandbox';
import { defaultSceneLabels, skyColor } from 'nav-wright';
import { useSceneLabels } from '../components/Scene';
import { lights as lightCatalog } from '../data/colregs';
import { PRESETS } from '../data/presets';
import { catalogs } from '../i18n';
import { DEFAULT_STATE, stateWith } from '../state/urlState';
import { useApp } from '../state/store';
import type { AppState, SandboxView, View } from '../state/urlState';

function render(
  view: View,
  extra: Partial<SandboxView> = {},
  locale: 'en' | 'fi' = 'en',
  facts: AppState['facts'] = DEFAULT_STATE.facts,
): string {
  // server rendering reads the store's initial snapshot, not its live one
  Object.assign(useApp.getInitialState(), {
    state: stateWith({ facts, sandbox: { view, ...extra } }),
  });
  return renderToStaticMarkup(
    <IntlProvider
      locale={locale}
      messages={catalogs[locale]}
      defaultLocale="en"
    >
      <Sandbox />
    </IntlProvider>,
  );
}

function withArcsHidden(fn: () => void) {
  vi.stubGlobal('window', {
    localStorage: { getItem: () => 'hidden', setItem: () => {} },
  });
  try {
    fn();
  } finally {
    vi.unstubAllGlobals();
  }
}

describe('Sandbox views', () => {
  const disabled = (html: string, id: string) =>
    new RegExp(`id="${id}"[^>]*disabled=""`).test(html) ||
    new RegExp(`disabled=""[^>]*id="${id}"`).test(html);

  it('opens on the 3D view, its camera tilt live', () => {
    expect(DEFAULT_STATE.sandbox.view).toBe('model');
    const html = render(DEFAULT_STATE.sandbox.view);
    expect(html).not.toContain('data-side=');
    expect(disabled(html, 'tilt')).toBe(false);
  });

  // one vessel, every tab draws the same controls, and one that does not
  // apply there stays in place, disabled
  const CONTROLS = [
    'theta',
    'tilt',
    'lights-only',
    'hull-hint',
    'range',
    'sky',
    'sea',
    'reflection',
    'waves',
    'horizon',
    'bloom',
    'hullLight',
    'moon',
    'mesh',
  ];

  it('the 3D view and the arcs show the same control set', () => {
    withArcsHidden(() => {
      for (const v of ['model', 'plan'] as const) {
        const html = render(v);
        for (const id of CONTROLS)
          expect(html, `${v} ${id}`).toContain(`id="${id}"`);
      }
    });
  });

  it('a control that does not apply to the view is disabled, not hidden', () => {
    const model = render('model');
    for (const id of ['lights-only', 'mesh', 'range', 'sky', 'sea', 'hull-hint'])
      expect(disabled(model, id), id).toBe(false);
    withArcsHidden(() => {
      const plan = render('plan');
      for (const id of [
        'tilt',
        'lights-only',
        'mesh',
        'range',
        'sky',
        'sea',
        'hull-hint',
      ])
        expect(disabled(plan, id), id).toBe(true);
    });
  });

  it('the waves wait for a reflection to break up', () => {
    expect(disabled(render('model'), 'waves')).toBe(true);
    expect(disabled(render('model', { reflection: 35 }), 'waves')).toBe(false);
  });

  it('lights only is off at first, parks the sea controls and keeps the rest', () => {
    const checked = (html: string) =>
      /id="lights-only"[^>]*checked=""/.test(html);
    expect(checked(render('model'))).toBe(false);
    const exam = render('model', { lightsOnly: true });
    expect(checked(exam)).toBe(true);
    for (const id of ['hull-hint', 'range', 'sky', 'sea', 'reflection', 'horizon', 'bloom', 'hullLight', 'moon'])
      expect(disabled(exam, id), id).toBe(true);
    for (const id of ['tilt', 'mesh', 'lights-only'])
      expect(disabled(exam, id), id).toBe(false);
  });

  it('shows the lights-only view beside the scene by default, and hides it on request', () => {
    const panel = (html: string) =>
      html.slice(html.indexOf('bearing-panel'), html.indexOf('arcs-panel'));
    const shown = panel(render('model'));
    expect(shown).toContain('<svg');
    expect(shown).toContain('aria-expanded="true"');
    const hidden = panel(render('model', { bearingAside: false }));
    expect(hidden).not.toContain('<svg');
    expect(hidden).toContain('aria-expanded="false"');
  });

  it('the side panel follows the exam view: lights only drops its sky', () => {
    const panel = (html: string) =>
      html.slice(html.indexOf('bearing-panel'), html.indexOf('arcs-panel'));
    expect(panel(render('model', { sky: 40 }))).toContain(
      `fill="${skyColor(0.4)}"`,
    );
    expect(panel(render('model', { sky: 40, lightsOnly: true }))).toContain(
      'fill="#000"',
    );
  });

  it('lights only is a 3D-view setting: in plan the box and the side panel both drop it', () => {
    withArcsHidden(() => {
      const plan = render('plan', { sky: 40, lightsOnly: true });
      expect(/id="lights-only"[^>]*checked=""/.test(plan)).toBe(false);
      const panel = plan.slice(
        plan.indexOf('bearing-panel'),
        plan.indexOf('arcs-panel'),
      );
      expect(panel).toContain(`fill="${skyColor(0.4)}"`);
    });
  });

  it('a stale profile view still lands on the 3D view, never the side profile', () => {
    const html = render('profile');
    expect(html).not.toContain('data-side=');
    expect(disabled(html, 'tilt')).toBe(false);
  });

  it('with the arcs panel shown, a plan view shows the 3D view and the arcs beside it', () => {
    const html = render('plan');
    expect(html).not.toContain('data-side=');
    expect(disabled(html, 'tilt')).toBe(false);
    expect(html).toContain('plan-svg');
  });

  /** The arcs' own words: their text, and each sector's name. */
  const planWords = (html: string) => {
    const from = html.indexOf('plan-svg');
    const svg = html.slice(from, html.indexOf('</svg>', from));
    return [
      ...[...svg.matchAll(/<text[^>]*>([^<]*)</g)].map((m) => m[1]!),
      ...[...svg.matchAll(/class="plan-sector"[^>]*aria-label="([^"]*)"/g)].map(
        (m) => m[1]!,
      ),
    ];
  };

  it('the arcs speak Finnish: the rose, the cutoff lines and every sector', () => {
    const ship = PRESETS.find((p) => p.id === 'ship')!.facts;
    const words = planWords(render('model', {}, 'fi', ship));
    expect(words).toEqual(
      expect.arrayContaining([
        'edessä',
        'tyyrpuurin sivulla',
        'perässä',
        'paapuurin sivulla',
        '22,5° poikkiviivan takana',
        'valkoinen mastovalo, 247,5°–112,5°',
        'vihreä oikea sivuvalo, 0°–112,5°',
        'punainen vasen sivuvalo, 247,5°–360°',
        'valkoinen perävalo, 112,5°–247,5°',
      ]),
    );
    // no preset's arcs keep a word of nav-wright's English
    const { planRose, planAbaftBeam } = defaultSceneLabels;
    const english = [
      ...Object.values(planRose!),
      planAbaftBeam!,
      ...Object.values(lightCatalog.lights).map((l) => l.term),
    ];
    let sectors = 0;
    for (const p of PRESETS) {
      const got = planWords(render('model', {}, 'fi', p.facts));
      sectors += got.filter((w) => w.includes('°–')).length;
      for (const w of got)
        for (const e of english) expect(w, `${p.id}: ${w}`).not.toContain(e);
    }
    expect(sectors).toBeGreaterThan(PRESETS.length);
  });

  it('in English the arcs name each sector by its light', () => {
    const ship = PRESETS.find((p) => p.id === 'ship')!.facts;
    expect(planWords(render('model', {}, 'en', ship))).toEqual(
      expect.arrayContaining([
        'stbd beam',
        '22.5° abaft the beam',
        'white masthead light, 247.5° to 112.5°',
        'red port sidelight, 247.5° to 360°',
      ]),
    );
  });

  it('supplies every word nav-wright’s plan view has a default for', () => {
    let labels: object = {};
    const Probe = () => {
      labels = useSceneLabels();
      return null;
    };
    renderToStaticMarkup(
      <IntlProvider locale="fi" messages={catalogs.fi} defaultLocale="en">
        <Probe />
      </IntlProvider>,
    );
    const plan = Object.keys(defaultSceneLabels).filter((k) =>
      k.startsWith('plan'),
    );
    expect(plan).toContain('planRose');
    expect(Object.keys(labels)).toEqual(expect.arrayContaining(plan));
  });

  it('3D view has a range control, 0.5 to 3 nm, opening at 0.5 nm', () => {
    const html = render('model');
    expect(html).toMatch(
      /id="range"[^>]*min="0.5"[^>]*max="3"[^>]*step="0.1"[^>]*value="0.5"/,
    );
  });

  it('with the arcs beside it, the 3D view stands alone with no tab bar', () => {
    const html = render('model');
    expect(html).not.toContain('role="tablist"');
  });

  it('compares nothing until a second jurisdiction is named', () => {
    const html = render('model');
    expect(html).toContain('compare-panel');
    expect(html).not.toContain('compare-side');
  });

  /** Her panel with US Inland beside International. */
  function comparePanel(facts: Partial<AppState['facts']>): string {
    Object.assign(useApp.getInitialState(), {
      state: stateWith({
        facts: {
          'fact:propulsion': 'propulsion:power',
          'fact:activity': 'activity:none',
          'fact:position': 'position:underway',
          'fact:making_way': true,
          'fact:length_m': 30,
          ...facts,
        },
        sandbox: { compare: 'us/inland' },
      }),
    });
    const html = renderToStaticMarkup(
      <IntlProvider locale="en" messages={catalogs.en} defaultLocale="en">
        <Sandbox />
      </IntlProvider>,
    );
    return html.match(/<section class="panel compare-panel"[\s\S]*?<\/section>/)?.[0] ?? '';
  }

  it('a vessel pushing ahead: a sternlight under International, two yellow towing lights in its place under US Inland', () => {
    const html = comparePanel({
      'fact:activity': 'activity:pushing',
      'fact:composite_unit': false,
    });
    const side = (j: string) =>
      html.match(new RegExp(`data-jurisdiction="${j}"[\\s\\S]*?</figcaption>`))?.[0] ?? '';
    expect(side('intl')).toMatch(/sternlight/);
    expect(side('us/inland')).toMatch(/towing light/);
    expect(html).toContain('light her differently');
  });

  // both rule sets ask for an all-round white and sidelights, each from an
  // entry of its own
  it('a 10 m power-driven vessel: equal lights read as the same', () => {
    const html = comparePanel({ 'fact:length_m': 10 });
    expect(html.match(/compare-side/g)).toHaveLength(2);
    expect(html).toContain('The same lights under International and US Inland.');
    expect(html).not.toContain('light her differently');
  });

  it('by day the comparison draws no pair and gives no verdict on lights', () => {
    const html = comparePanel({
      'fact:activity': 'activity:pushing',
      'fact:composite_unit': false,
      'fact:time': 'time:day',
    });
    expect(html).toContain('hide by day');
    expect(html).not.toContain('compare-side');
    expect(html).not.toContain('light her differently');
  });

  it('hiding the arcs panel brings the Arcs tab back beside the 3D view', () => {
    withArcsHidden(() => {
      const html = render('plan');
      expect(html.match(/role="tab"/g)).toHaveLength(2);
      expect(html.match(/aria-selected="true"/g)).toHaveLength(1);
      expect(html).toContain('plan-svg');
    });
  });
});
