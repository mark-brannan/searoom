// The USCG figures that draw a day shape, by the paragraph they belong beside:
// colregs `images.json` records each figure's `shapes` and `paragraphs`.

import { images } from './colregs';
import { casesForEntry } from './cites';
import { resolveEntries, resolveSkeleton } from './jurisdictions';
import { entriesByParagraph } from './rulesSearch';
import { evaluateSignalsIn } from '../engine/evaluate';
import type { FactRecord } from '../engine/types';

export interface ShapeFigure {
  name: string;
  /** the situation the figure opens in the Sandbox, by day */
  situation?: { facts: FactRecord; jurisdiction: string };
}

type Situation = NonNullable<ShapeFigure['situation']>;

function drawsShapes({ facts, jurisdiction }: Situation): boolean {
  const ev = evaluateSignalsIn(jurisdiction, facts);
  return [...ev.displays.slice(0, 1), ...ev.optionalAdditions].some(
    (d) => d.shapes.length > 0,
  );
}

/** The first fixture of these entries that shows a shape, else the first. */
function situationFor(entryIds: string[]): Situation | undefined {
  let first: Situation | undefined;
  for (const id of entryIds) {
    for (const c of casesForEntry(id)) {
      const s: Situation = {
        ...c,
        facts: { ...c.facts, 'fact:time': 'time:day' },
      };
      if (drawsShapes(s)) return s;
      first ??= s;
    }
  }
  return first;
}

export function shapeFiguresByParagraph(
  jurisdiction: string,
): Map<string, ShapeFigure[]> {
  const skeleton = resolveSkeleton(jurisdiction);
  const inForce = new Map(resolveEntries(jurisdiction).map((e) => [e.id, e]));
  const citing = entriesByParagraph(jurisdiction);
  const out = new Map<string, ShapeFigure[]>();
  for (const [name, figure] of Object.entries(images.images)) {
    if (!figure.shapes?.length) continue;
    // once, beside the first of its paragraphs this jurisdiction spells
    const path = figure.paragraphs?.find((p) => skeleton[p]);
    if (!path) continue;
    const own = (figure.entries ?? []).flatMap((id) => inForce.get(id) ?? []);
    // a figure whose every entry is tombstoned illustrates no norm here
    if (figure.entries?.length && own.length === 0) continue;
    // an entry that names a shape opens on one, so it goes first
    const candidates = [
      ...own.filter((e) => e.shapes?.length),
      ...own,
      ...(citing.get(path) ?? []),
    ].map((e) => e.id);
    if (!out.has(path)) out.set(path, []);
    out.get(path)!.push({ name, situation: situationFor(candidates) });
  }
  return out;
}
