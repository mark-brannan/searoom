// The walks over every mesh, hull scene and fact record take seconds each. A
// pull request walks every nth item; .github/workflows/full-walk.yml walks all
// of them weekly. Whole locally: FULL_WALK=1 npm test
export const FULL_WALK = process.env.FULL_WALK === '1';

export const sample = <T>(items: T[], nth: number, keep: (x: T) => boolean = () => false): T[] =>
  FULL_WALK ? items : items.filter((x, i) => i % nth === 0 || keep(x));
