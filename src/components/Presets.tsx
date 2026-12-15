// Presets gallery (searoom#103): a boat first, the facts second. Each preset
// is a fact record shown as her thumbnail; picking one patches state exactly
// as editing the fact controls would, so the URL carries it.

import { useIntl } from 'react-intl';
import type { Patch } from '../state/store';
import { usePatch, useSituation } from '../state/store';
import { PRESETS, presetFor } from '../data/presets';
import { meshOnChange } from '../render/hullModels';
import { PresetThumb } from './PresetThumb';
import { rovingKeyDown } from './roving';

export function Presets() {
  const { facts, jurisdiction } = useSituation();
  const patch = usePatch();
  const intl = useIntl();
  const current = presetFor(facts)?.id;
  return (
    <div
      className="presets"
      role="radiogroup"
      onKeyDown={rovingKeyDown}
      aria-label={intl.formatMessage({ id: 'presets.label' })}
    >
      {PRESETS.map((p) => (
        <button
          key={p.id}
          type="button"
          className={`preset-card${current === p.id ? ' active' : ''}`}
          role="radio"
          aria-checked={current === p.id}
          tabIndex={(current ?? PRESETS[0]!.id) === p.id ? 0 : -1}
          onClick={() => {
            const change: Patch = {
              facts: { ...p.facts },
              // a preset is one vessel: any group goes with the record
              group: [],
              sandbox: { displayIndex: 0, additionsOn: [] },
            };
            const mesh = meshOnChange(facts, p.facts);
            if (mesh !== undefined) change.sandbox = { ...change.sandbox, mesh };
            patch(change);
          }}
        >
          <PresetThumb facts={p.facts} jurisdiction={jurisdiction} />
          <span className="preset-name">
            {intl.formatMessage({ id: `preset.${p.id}` })}
          </span>
        </button>
      ))}
    </div>
  );
}
