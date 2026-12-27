import { groceryKey } from './grocery'
import type { GroceryItem } from './grocery'

export function removeExtra(existing: GroceryItem[], key: string): GroceryItem[] {
  return existing.filter(i => groceryKey(i) !== key)
}
