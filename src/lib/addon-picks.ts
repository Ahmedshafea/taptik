import type { MenuOptionGroup } from './types';

/** How many add-ons of a group may be picked: the rule both the menu and the order check. */
export function pickRange(group: Pick<MenuOptionGroup, 'kind' | 'is_required' | 'min_pick' | 'max_pick' | 'options'>): { min: number; max: number } {
  const total = group.options.length;
  const max = group.kind === 'single' ? 1 : group.max_pick ? Math.min(group.max_pick, total) : total;
  const min = Math.min(max, group.min_pick ?? (group.is_required ? 1 : 0));
  return { min, max };
}
