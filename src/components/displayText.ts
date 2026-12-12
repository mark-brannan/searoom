// A display in words: what it shows and why. The chips print these, and
// the Sandbox's live announcement and the scene's text equivalent say them,
// so a screen reader hears the same words a sighted learner reads.

import { useIntl } from 'react-intl';
import { entryById } from './entryById';
import { gatesOf, lightParts, reasonParts } from './displayReason';
import type { Gate, LightPart } from './displayReason';
import type {
  Display,
  DisplayLight,
  DisplayShape,
  DisplayEvaluation,
  Modality,
} from '../engine/types';

const OP_SYMBOL: Record<Gate['op'], string> = {
  lt: '<',
  lte: '≤',
  gt: '>',
  gte: '≥',
};

// `fact:length_m` -> `m`, `fact:max_speed_kn` -> `kn`: the unit is the fact
// id's own suffix, so a new scalar fact needs no table here.
function unitFor(fact: string): string {
  const suffix = fact.split('_').pop() ?? '';
  return suffix;
}

/** What a display shows, in the package catalog's own words. */
export function useLightText() {
  const intl = useIntl();
  // What the chip shows: "1 × white all-round light + sidelights". The
  // light's label is the package's
  // (`light.all_round`), lowercased into the phrase; colour, character and
  // count are composed around it by the app's messages, since word order is
  // the language's to decide (REQ-LANG-6).
  const lightText = (lights: readonly DisplayLight[]) => {
    const parts = lightParts(lights);
    if (parts.length === 0)
      return intl.formatMessage({ id: 'sandbox.display.light.none' });
    const one = (p: LightPart) => {
      let light = intl
        .formatMessage({ id: `light.${p.light.replace(/^light:/, '')}` })
        .toLocaleLowerCase(intl.locale);
      if (p.color)
        light = intl.formatMessage(
          { id: 'sandbox.display.light.colored' },
          { color: intl.formatMessage({ id: `color.${p.color}` }), light },
        );
      if (p.character === 'flashing')
        light = intl.formatMessage(
          { id: 'sandbox.display.light.flashing' },
          { light },
        );
      if (p.count !== undefined)
        light = intl.formatMessage(
          { id: 'sandbox.display.light.counted' },
          { count: p.count, light },
        );
      return light;
    };
    const joined = parts.map(one).join(' + ');
    return parts.some((p) => p.combined)
      ? intl.formatMessage(
          { id: 'sandbox.display.light.combined' },
          { lights: joined },
        )
      : joined;
  };
  return lightText;
}

/** A display's day shapes in the package catalog's words, top to bottom as
 * the data lists them: "ball + diamond + ball". */
export function useShapeText() {
  const intl = useIntl();
  return (shapes: readonly DisplayShape[]) => {
    if (shapes.length === 0)
      return intl.formatMessage({ id: 'sandbox.display.shape.none' });
    return shapes
      .map(({ spec }) => {
        const word = intl.formatMessage({
          id: `shape.${spec.shape.replace(/^shape:/, '')}`,
        });
        // sentence-case the catalog word only: flag "A" keeps its letter
        const shape = word.replace(/^./, (c) => c.toLocaleLowerCase(intl.locale));
        return (spec.count ?? 1) > 1
          ? intl.formatMessage(
              { id: 'sandbox.display.shape.counted' },
              { count: spec.count, shape },
            )
          : shape;
      })
      .join(' + ');
  };
}

export function useDisplayText(evaln: DisplayEvaluation, day = false) {
  const intl = useIntl();
  const lightText = useLightText();
  const shapeText = useShapeText();
  // What she shows: by day her shapes, since the views hide her lights then
  // (ruling card 179218534932c5ced2's default); by night her lights.
  const shownText = (d: Display) =>
    day ? shapeText(d.shapes) : lightText(d.lights);

  // `< 50 m`, `<= 7 kn`: symbols and SI units, not prose, so the only
  // translated part is the "no gate" case.
  const gateText = (gates: Gate[]) =>
    gates.length === 0
      ? intl.formatMessage({ id: 'sandbox.display.gate.any' })
      : gates
          .map((g) => `${OP_SYMBOL[g.op]} ${g.value} ${unitFor(g.fact)}`)
          .join(', ');

  const modalityText = (m: Modality) =>
    intl.formatMessage({ id: `modality.${m.replace(/^modality:/, '')}` });

  // Why: one line per chip, read from the entry that makes this display
  // differ from its neighbours: cite, modality, gate. "30(b) · Permitted ·
  // < 50 m". Entries that share a modality and gate share the line —
  // "23(a)(i) + 23(a)(iii)-(iv) · Required · any length".
  const whyText = (d: Display) => {
    const lines = reasonParts(
      d,
      evaln.displays,
      entryById,
      evaln.modalities,
    ).map((part) => ({
      cite: part.cite,
      modality: modalityText(part.modality),
      gate: gateText(part.gates),
    }));
    const first = lines[0];
    if (
      first &&
      lines.every((l) => l.modality === first.modality && l.gate === first.gate)
    )
      return intl.formatMessage(
        { id: 'sandbox.display.reason' },
        { ...first, cite: lines.map((l) => l.cite).join(' + ') },
      );
    return lines
      .map((l) => intl.formatMessage({ id: 'sandbox.display.reason' }, l))
      .join(' + ');
  };

  // a lawful addition's why: its own cite, modality and gate
  const additionWhyText = (id: string, cite: string) => {
    const entry = entryById.get(id);
    return intl.formatMessage(
      { id: 'sandbox.display.reason' },
      {
        cite,
        modality: modalityText(
          evaln.modalities[id] ?? entry?.modality ?? 'modality:may',
        ),
        gate: gateText(entry ? gatesOf(entry) : []),
      },
    );
  };

  return { lightText, shapeText, shownText, whyText, additionWhyText };
}
