/**
 * A group's pick rule as one plain sentence for the owner: the key in the `addons.rule`
 * messages and its values. Used by the group cards and, live, by the group editor.
 */
export function ruleSentence(group: { kind: 'addons' | 'variants'; min_pick: number; max_pick: number | null }): {
  key: 'variants' | 'oneRequired' | 'oneOptional' | 'anyOptional' | 'upToOptional' | 'atLeast' | 'between' | 'exactly';
  values: Record<string, number>;
} {
  const { min_pick: min, max_pick: max } = group;
  if (group.kind === 'variants') return { key: 'variants', values: {} };
  if (max === 1) return { key: min > 0 ? 'oneRequired' : 'oneOptional', values: {} };
  if (min === 0) return max ? { key: 'upToOptional', values: { n: max } } : { key: 'anyOptional', values: {} };
  if (!max) return { key: 'atLeast', values: { n: min } };
  return min === max ? { key: 'exactly', values: { n: max } } : { key: 'between', values: { min, max } };
}
