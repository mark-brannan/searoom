// The radar picture against the record it is drawn from: the echo on her
// bearing at her range, her track through the closest point, and the arrows
// of the manoeuvre from own ship.
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { IntlProvider } from 'react-intl';
import { RadarPlot, radarScale } from './RadarPlot';
import { SIZE } from './ManoeuvreOverlay';
import { catalogs } from '../i18n';
import { ENCOUNTER_PRESETS } from '../data/encounterPresets';
import { encounterIn } from '../engine/encounter';
import { guidanceFor } from '../engine/manoeuvre';
import type { Guidance } from '../engine/manoeuvre';
import { pairScene, withDerived, withRestricted } from '../engine/situation';
import type { Situation } from '../engine/situation';

const NM = 1852;
const J = 'intl';

function render(situation: Situation): string {
  const s = withRestricted(situation, true);
  const g = guidanceFor(J, s, encounterIn(J, s)!) as Guidance;
  return renderToStaticMarkup(
    <IntlProvider locale="en" messages={catalogs.en} defaultLocale="en">
      <RadarPlot scene={pairScene(s)!} step={g.steps[0]} />
    </IntlProvider>,
  );
}

const nums = (tag: string, names: string[]) =>
  names.map((n) => Number(new RegExp(` ${n}="([^"]+)"`).exec(tag)![1]));
const tagOf = (html: string, cls: string) =>
  new RegExp(`<(?:line|circle)[^>]*class="${cls}"[^>]*>`).exec(html)![0];
/** nm east and north of own ship, by the picture's own rings. */
function nm(html: string, x: number, y: number): [number, number] {
  const [r] = nums(tagOf(html, 'radar-face'), ['r']);
  const scale = Number(/data-scale-nm="([^"]+)"/.exec(html)![1]);
  return [((x - SIZE / 2) / r!) * scale, ((SIZE / 2 - y) / r!) * scale];
}
const bearingOf = ([e, n]: [number, number]) =>
  ((Math.atan2(e, n) * 180) / Math.PI + 360) % 360;

describe('the radar picture', () => {
  for (const { id, situation } of ENCOUNTER_PRESETS) {
    const scene = pairScene(situation)!;
    const html = render(situation);

    it(`${id}: the echo is on her bearing at her range`, () => {
      const [x1, y1, x2, y2] = nums(tagOf(html, 'radar-echo'), ['x1', 'y1', 'x2', 'y2']);
      const at = nm(html, (x1! + x2!) / 2, (y1! + y2!) / 2);
      expect(Math.hypot(...at)).toBeCloseTo(scene.rangeM / NM, 6);
      const off = bearingOf(at) - scene.ownHeading - scene.relativeBearing;
      expect(Math.cos((off * Math.PI) / 180)).toBeCloseTo(1, 6);
    });

    it(`${id}: her track runs through the closest point, at the CPA`, () => {
      const cpa = html.slice(html.indexOf('data-cpa'));
      const [cx, cy] = nums(/<circle[^>]*>/.exec(cpa)![0], ['cx', 'cy']);
      const closest = nm(html, cx!, cy!);
      // the record holds the TCPA to a second, so the CPA to a few metres
      expect(Math.hypot(...closest)).toBeCloseTo(scene.cpa!.cpaM / NM, 2);
      const [x1, y1, x2, y2] = nums(tagOf(html, 'radar-track'), ['x1', 'y1', 'x2', 'y2']);
      const [a, b] = [nm(html, x1!, y1!), nm(html, x2!, y2!)];
      const cross =
        (b[0] - a[0]) * (closest[1] - a[1]) - (b[1] - a[1]) * (closest[0] - a[0]);
      expect(cross).toBeCloseTo(0, 6);
    });
  }

  it('one course and speed: an echo that stays put, with no track or trail', () => {
    const s = ENCOUNTER_PRESETS.find((p) => p.id === 'overtaking')!.situation;
    const html = render(
      withDerived({ ...s, self: { ...s.self, kin: { ...s.self.kin, 'kin:sog_kn': 7 } } }),
    );
    expect(html).toContain('radar-echo');
    expect(html).not.toContain('radar-track');
    expect(html).not.toContain('radar-trail');
    expect(html).not.toContain('data-cpa');
  });

  it('holds her inside the outer ring at any range', () => {
    for (const range of [0.1, 0.7, 2, 11, 95, 400])
      expect(radarScale(range)).toBeGreaterThan(range);
  });
});
