// Single import point for the colregs package data. The app renders only
// what this data says (sprint boundary: no edits, no invented content).

// `with { type: 'json' }` matches how colregs-engine itself imports
// colregs/package.json and colregs/data/facts.json (src/evaluate.ts) —
// Vite/esbuild otherwise flags the same JSON module as imported with
// inconsistent attributes across the two packages.
import applicabilityJson from 'colregs/data/applicability.json' with { type: 'json' };
import editionsJson from 'colregs/data/editions.json' with { type: 'json' };
import factsJson from 'colregs/data/facts.json' with { type: 'json' };
import geometryJson from 'colregs/data/geometry.json' with { type: 'json' };
import imagesJson from 'colregs/data/images.json' with { type: 'json' };
import lightsJson from 'colregs/data/lights.json' with { type: 'json' };
import rulesJson from 'colregs/data/rules.json' with { type: 'json' };
import shapesJson from 'colregs/data/shapes.json' with { type: 'json' };
import colregsPkg from 'colregs/package.json' with { type: 'json' };
import enginePkg from 'colregs-engine/package.json' with { type: 'json' };
import navWrightPkg from 'nav-wright/package.json' with { type: 'json' };

import type { ApplicabilityData, LightsData, Paragraph } from '../engine/types';
import type { ShapesData } from 'nav-wright';

/**
 * ADR 0018's `suppressions[]` and ADR 0020's skeleton forest are newer than
 * the generated types colregs-engine ships, so both are typed here against
 * colregs' own schema until a regenerated engine carries them.
 */
export interface EntrySuppressionRow {
  jurisdiction: string;
  suppresses: string;
  cite: string;
  why: string;
}

/**
 * One tree of the skeleton forest (ADR 0020): a root states its grammar and
 * every row; a delta names the jurisdiction it inherits and states only its
 * own rows and the paths it suppresses.
 */
export interface SkeletonTree {
  root?: { grammar: string };
  inherits?: string;
  note?: string;
  paragraphs: Record<string, Paragraph>;
  suppressions?: { path: string; why: string }[];
}

export const applicability = applicabilityJson as unknown as ApplicabilityData & {
  suppressions?: EntrySuppressionRow[];
};
export const lights = lightsJson as unknown as LightsData;
/** The day shapes an entry names by id (Rule 20(d), Annex I 6). */
export const shapes = shapesJson as unknown as ShapesData;
export const rules = rulesJson as unknown as {
  note?: string;
  skeletons: Record<string, SkeletonTree>;
};
export const facts = factsJson as Record<string, unknown>;
export const geometry = geometryJson as Record<string, unknown>;
export const images = imagesJson as unknown as {
  images: Record<
    string,
    {
      file: string;
      captions?: string[];
      entries?: string[];
      paragraphs?: string[];
      /** the day shapes the figure draws, top to bottom */
      shapes?: string[];
      source?: string;
      rights?: string;
    }
  >;
};

/** The instrument-and-edition registry of ADR 0013 / REQ-LANG-10. */
export interface EditionRow {
  amended_through?: string;
  in_force?: string;
  edition_status?: string;
  note?: string;
}

export const editions = editionsJson as unknown as {
  jurisdictions: Record<
    string,
    {
      instrument: string;
      skeleton: string;
      editions: Record<string, EditionRow>;
    }
  >;
};

export const colregsVersion: string = (colregsPkg as { version: string })
  .version;
export const engineVersion: string = (enginePkg as { version: string })
  .version;
export const navWrightVersion: string = (navWrightPkg as { version: string })
  .version;
