// searoom#128's done-when: every encounter fixture colregs ships renders
// with the right roles and the deciding paragraph, and switching the sloop
// to power flips a sail verdict to crossing with the reason visible.
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { IntlProvider } from 'react-intl';
import fixturesJson from 'colregs/fixtures/situation-fixtures.json' with { type: 'json' };
import { RolesPanel, keyLabel } from './RolesPanel';
import { catalogs } from '../i18n';
import { ENCOUNTER_PRESETS } from '../data/encounterPresets';
import { PRESETS } from '../data/presets';
import { ruleOf } from '../data/cites';
import { JURISDICTION_IDS, resolveEntries } from '../data/jurisdictions';
import { ENCOUNTER_RULES, citeOf, encounterIn, verdictOf } from '../engine/encounter';
import { sightingOf, withVesselFacts } from '../engine/situation';
import type { Situation } from '../engine/situation';
import type { FactRecord } from '../engine/types';

const fixtures = fixturesJson as unknown as {
  jurisdiction: string;
  cases: { name: string; status: string; situation: Situation }[];
};
const J = fixtures.jurisdiction;
const en = catalogs.en;

function render(s: Situation): string {
  const encounter = encounterIn(J, s)!;
  return renderToStaticMarkup(
    <IntlProvider locale="en" messages={en} defaultLocale="en">
      <RolesPanel situation={s} encounter={encounter} jurisdiction={J} />
    </IntlProvider>,
  );
}

/** The role badge shown in a seat, by its class. */
const badge = (html: string, seat: 'self' | 'other') =>
  new RegExp(`data-seat="${seat}"><span class="badge role ([a-z-]+)"`).exec(html)?.[1];

/** One Rule's own block in the elimination, to the next Rule's, so a
 * reason is read where it is shown and not under a later Rule. */
function ruleBlock(html: string, rule: string): string {
  const start = html.indexOf(`data-rule="${rule}"`);
  expect(start).toBeGreaterThanOrEqual(0);
  // the last Rule ends where the latch lines or the section do
  const ends = [
    html.indexOf('data-rule="', start + 1),
    html.indexOf('class="elim why-latch"', start),
    html.indexOf('</section>', start),
  ].filter((i) => i >= 0);
  return html.slice(start, Math.min(...ends));
}

describe('every encounter fixture renders its roles and the deciding paragraph', () => {
  for (const c of fixtures.cases.filter((x) => x.status === 'binding'))
    it(c.name, () => {
      const html = render(c.situation);
      const v = verdictOf(encounterIn(J, c.situation)!.evaluation);
      expect(badge(html, 'self')).toBe((v.self?.role ?? 'role:none').replace('role:', ''));
      expect(badge(html, 'other')).toBe((v.other?.role ?? 'role:none').replace('role:', ''));
      if (sightingOf(c.situation) === 'restricted') {
        // no Rule of Section II is in play, so none is gone through
        expect(html).toContain('class="deciding" data-entry="rule:19a"');
        expect(html).toContain('data-line="noRoles"');
        return;
      }
      if (v.by) {
        expect(html).toContain(`class="deciding" data-entry="${v.by}"`);
        expect(html).toContain(
          en['encounters.roles.decidedBy']!.replace('{cite}', citeOf(v.by)),
        );
        // the paragraph itself, quoted
        expect(html).toMatch(/class="deciding"[^]*class="rule-text/);
      } else {
        expect(html).toContain(en['encounters.roles.none']);
      }
      // every Rule that decides encounters is accounted for
      for (const rule of ['12', '13', '14', '15', '18'])
        expect(html).toContain(`data-rule="${rule}"`);
    });
});

describe('the sloop under power', () => {
  const preset = (id: string) => ENCOUNTER_PRESETS.find((p) => p.id === id)!.situation;
  const sloop = PRESETS.find((p) => p.id === 'sloop')!.facts;
  const underPower: FactRecord = { ...sloop, 'fact:propulsion': 'propulsion:power' };

  it('power meets sail: Rule 18 decides, and Rule 15 fails on her propulsion', () => {
    const html = render(preset('power-sail'));
    expect(html).toContain('Rule 18 decides it');
    expect(ruleBlock(html, '15')).toContain(
      'The other vessel — Propulsion: Power-driven (it is Sailing)',
    );
  });

  it('flips to crossing, with the reason visible', () => {
    const html = render(withVesselFacts(preset('power-sail'), 'other', underPower));
    expect(html).toContain('Crossing, Rule 15');
    expect(badge(html, 'self')).toBe('give-way');
    // why Rule 18 no longer decides: she is not a sailing vessel
    expect(ruleBlock(html, '18')).toContain(
      'The other vessel — Rule 18 class: Sailing vessel (it is Power-driven vessel)',
    );
  });

  it('two sloops on opposite tacks, both under power, are crossing', () => {
    const s = preset('sail-opposite-tacks');
    expect(render(s)).toContain('Rule 12 decides it');
    const both = withVesselFacts(withVesselFacts(s, 'self', underPower), 'other', underPower);
    const html = render(both);
    expect(html).toContain('Crossing, Rule 15');
    expect(ruleBlock(html, '12')).toContain('Own ship — Propulsion: Sailing (it is Power-driven)');
  });
});

describe('every key a clause can name has a label', () => {
  /** The flat keys an encounter Rule's predicate names, any_of included. */
  const keysOf = (when: Record<string, unknown>): string[] =>
    Object.entries(when).flatMap(([k, c]) =>
      k === 'any_of' ? (c as Record<string, unknown>[]).flatMap(keysOf) : [k],
    );
  for (const j of JURISDICTION_IDS)
    it(j, () => {
      const keys = new Set(
        resolveEntries(j)
          .filter((e) => (ENCOUNTER_RULES as readonly string[]).includes(ruleOf(e.cite)))
          .flatMap((e) => keysOf((e.when ?? {}) as Record<string, unknown>)),
      );
      expect(keys.size).toBeGreaterThan(0);
      for (const k of keys)
        for (const seat of ['self', 'other'] as const) {
          const { id } = keyLabel(k, seat);
          expect(en[id], `${k} from ${seat}: ${id}`).toBeDefined();
          expect(catalogs.fi[id], `${k} from ${seat}: ${id} (fi)`).toBeDefined();
        }
    });

  it("13(b) reads the other's bearing of own ship as her aspect", () => {
    const html = render(ENCOUNTER_PRESETS.find((p) => p.id === 'crossing-starboard')!.situation);
    expect(ruleBlock(html, '13')).toContain('The other vessel — Aspect: own ship off her bow (°)');
  });
});

describe('a negated compound condition is grouped', () => {
  it('overtaking: Rule 15 needs a bearing outside the whole overtaking sector', () => {
    const html = render(ENCOUNTER_PRESETS.find((p) => p.id === 'overtaking')!.situation);
    expect(ruleBlock(html, '15')).toContain(
      'not (more than 112.5 (22.5° abaft the starboard beam) and less than 247.5 (22.5° abaft the port beam))',
    );
  });
});

describe('the conduct strip', () => {
  const preset = (id: string) => ENCOUNTER_PRESETS.find((p) => p.id === id)!.situation;

  it('no role, no duty: says so before Rule 8 and Rule 2', () => {
    const s = preset('crossing-starboard');
    const html = render({
      ...s,
      pair: { ...s.pair, geo: { ...s.pair?.geo, 'geo:risk_of_collision': false } },
    } as Situation);
    expect(html).toContain(en['encounters.roles.none']);
    const strip = html.slice(html.indexOf('class="conduct"'));
    expect(strip).toContain(en['encounters.conduct.none']);
    expect(strip).not.toContain('aria-current="step"');
  });

  it('a duty: no such line', () => {
    expect(render(preset('crossing-starboard'))).not.toContain(en['encounters.conduct.none']);
  });

  it('give-way: Rule 16 now, then Rule 8 and Rule 2', () => {
    const html = render(preset('crossing-starboard'));
    const strip = html.slice(html.indexOf('class="conduct-strip"'));
    expect(strip).toMatch(/aria-current="step"><div class="conduct-head"><strong>16</);
    expect(strip.indexOf('<strong>16<')).toBeLessThan(strip.indexOf('<strong>8<'));
    expect(strip).toContain('<strong>2(a)<');
    expect(html).toContain('The other vessel: Stand on, under 17(a)(i).');
  });

  it('stand-on: 17(a) to (d), the phase she is in marked', () => {
    const html = render(preset('crossing-port'));
    for (const p of ['17(a)(i)', '17(a)(ii)', '17(b)', '17(c)', '17(d)'])
      expect(html).toContain(`<strong>${p}</strong>`);
    expect(html).toMatch(/aria-current="step"><div class="conduct-head"><strong>17\(a\)\(i\)</);
  });

  it('crossing, not overtaking: the 22.5° abaft the beam test is named', () => {
    const html = render(preset('crossing-starboard'));
    expect(ruleBlock(html, '13')).toContain('112.5 (22.5° abaft the starboard beam)');
    // and what the 13(d) latch would change
    expect(html).toContain('Had own ship been overtaking before (13(d)): Overtaking, Rule 13');
  });
});
