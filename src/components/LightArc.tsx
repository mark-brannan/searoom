// The arc a light shows over, seen from above: the vessel at the centre, her
// bow up, the sector the light is visible across drawn in its own colour.
// A picture beside the words of a light definition (Rule 21), so a learner
// sees "225°, right ahead to 22.5° abaft the beam" instead of only reading it.

const CX = 50;
const CY = 50;
const R = 42;

// the app's own light colours; a light whose colour the citing rule fixes is
// drawn neutral
const FILL: Record<string, string> = {
  white: 'var(--white-light)',
  red: 'var(--red)',
  green: 'var(--green)',
  yellow: 'var(--yellow)',
};

const at = (deg: number): [number, number] => {
  const a = (deg * Math.PI) / 180;
  return [CX + R * Math.sin(a), CY - R * Math.cos(a)];
};

/** The sector path from `from` clockwise through `span` degrees. */
export function sectorPath(from: number, span: number): string {
  if (span >= 360) {
    return `M${CX - R} ${CY}a${R} ${R} 0 1 0 ${2 * R} 0a${R} ${R} 0 1 0 ${-2 * R} 0Z`;
  }
  const [x1, y1] = at(from);
  const [x2, y2] = at(from + span);
  return `M${CX} ${CY}L${x1.toFixed(2)} ${y1.toFixed(2)}A${R} ${R} 0 ${span > 180 ? 1 : 0} 1 ${x2.toFixed(2)} ${y2.toFixed(2)}Z`;
}

export function LightArc({
  color,
  from,
  span,
}: {
  color: string | null;
  from: number;
  span: number;
}) {
  return (
    <svg
      className="light-arc"
      viewBox="0 0 100 100"
      role="presentation"
      aria-hidden="true"
      data-testid="light-arc"
    >
      <circle cx={CX} cy={CY} r={R} fill="none" stroke="var(--dim)" strokeWidth="0.6" strokeDasharray="2 2" />
      <path
        d={sectorPath(from, span)}
        fill={(color && FILL[color]) || 'var(--dim)'}
        fillOpacity="0.55"
        stroke={(color && FILL[color]) || 'var(--dim)'}
        strokeWidth="0.8"
      />
      {/* the vessel, bow up */}
      <path d={`M${CX} ${CY - 9}L${CX + 5} ${CY + 7}L${CX - 5} ${CY + 7}Z`} fill="var(--text)" />
    </svg>
  );
}
