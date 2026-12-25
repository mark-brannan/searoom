// The overlay works out where SceneView puts the vessels; this holds the two
// to each other, and checks that every preset draws both manoeuvres.
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { IntlProvider } from 'react-intl';
import { Encounters } from '../modes/Encounters';
import { catalogs } from '../i18n';
import { ENCOUNTER_PRESETS } from '../data/encounterPresets';
import type { Situation } from '../engine/situation';
import { useApp } from '../state/store';
import { stateWith } from '../state/urlState';

function render(situation: Situation): string {
  Object.assign(useApp.getInitialState(), {
    state: stateWith({ mode: 'encounters', encounters: { situation } }),
  });
  return renderToStaticMarkup(
    <IntlProvider locale="en" messages={catalogs.en} defaultLocale="en">
      <Encounters />
    </IntlProvider>,
  );
}

const points = (tag: string) =>
  Object.fromEntries(
    [...tag.matchAll(/(x1|y1|x2|y2)="([^"]+)"/g)].map(([, k, v]) => [k, Number(v)]),
  ) as Record<'x1' | 'y1' | 'x2' | 'y2', number>;

describe('the manoeuvre drawn on the plan', () => {
  for (const { id, situation } of ENCOUNTER_PRESETS)
    it(`${id}: a lawful and a prohibited course, each from its vessel`, () => {
      const html = render(situation);
      const centre = (vessel: string) =>
        new RegExp(`data-vessel="${vessel}" transform="translate\\(([\\d.-]+) ([\\d.-]+)\\)`)
          .exec(html)!
          .slice(1)
          .map(Number);
      const arrows = [
        ...html.matchAll(
          /data-manoeuvre="(\w+)" data-vessel-seat="(\w+)" data-heading="([\d.]+)"><line ([^>]*)>/g,
        ),
      ];
      expect(new Set(arrows.map((a) => a[1]))).toEqual(new Set(['lawful', 'prohibited']));
      for (const [, , seat, heading, line] of arrows) {
        const [cx, cy] = centre(seat === 'self' ? 'own' : 'target') as [number, number];
        const { x1, y1, x2, y2 } = points(line!);
        // the arrow lies on the ray from the vessel's drawn centre along the heading
        for (const [x, y] of [
          [x1, y1],
          [x2, y2],
        ] as const) {
          const px = Math.hypot(x - cx, y - cy);
          const a = (Number(heading) * Math.PI) / 180;
          expect(x).toBeCloseTo(cx + px * Math.sin(a), 6);
          expect(y).toBeCloseTo(cy - px * Math.cos(a), 6);
        }
      }
    });

  it('draws the wind for a Rule 12 encounter only', () => {
    for (const { id, situation } of ENCOUNTER_PRESETS)
      expect(render(situation).includes('data-wind-from'), id).toBe(
        id.startsWith('sail-'),
      );
  });

  it('puts the lines and their paragraphs in the roles panel', () => {
    const html = render(ENCOUNTER_PRESETS.find((p) => p.id === 'crossing-port')!.situation);
    expect(html).toContain('data-line="hold" data-cites="17(a)(i) 15(a)"');
    expect(html).toContain('data-signal="34d"');
    for (const cite of ['17(a)(i)', '17(a)(ii)', '17(b)'])
      expect(html).toMatch(new RegExp(`role="radio"[^>]*data-step="${cite.replace(/[()]/g, '\\$&')}"`));
  });
});
