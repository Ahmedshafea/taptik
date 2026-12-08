import {
  Apple,
  Banana,
  Bean,
  Beef,
  Beer,
  Baby,
  Cake,
  CakeSlice,
  Candy,
  Carrot,
  ChefHat,
  Cherry,
  Citrus,
  Coffee,
  Cookie,
  CookingPot,
  Croissant,
  CupSoda,
  Dessert,
  Donut,
  Drumstick,
  Egg,
  EggFried,
  Fish,
  Flame,
  Gift,
  GlassWater,
  Grape,
  Ham,
  IceCreamBowl,
  IceCreamCone,
  Leaf,
  Martini,
  Milk,
  Moon,
  Nut,
  Percent,
  Pizza,
  Popcorn,
  Popsicle,
  Salad,
  Sandwich,
  Shell,
  Soup,
  Sparkles,
  Star,
  Sunrise,
  Utensils,
  UtensilsCrossed,
  Vegan,
  Wheat,
  Wine,
  type LucideIcon,
} from 'lucide-react';

/**
 * Icons an owner can give a menu section or item. Keys are stored in the
 * database, so a key is never renamed; the first eleven are the original
 * section icons. Labels live in the translation files (menu.icons.<key>).
 */
export type MenuIconGroup = 'drinks' | 'food' | 'sweets' | 'special';

export const MENU_ICONS: { key: string; Icon: LucideIcon; group: MenuIconGroup }[] = [
  // drinks
  { key: 'coffee', Icon: Coffee, group: 'drinks' },
  { key: 'tea', Icon: Leaf, group: 'drinks' },
  { key: 'cold', Icon: CupSoda, group: 'drinks' },
  { key: 'juice', Icon: Citrus, group: 'drinks' },
  { key: 'milk', Icon: Milk, group: 'drinks' },
  { key: 'water', Icon: GlassWater, group: 'drinks' },
  { key: 'cocktail', Icon: Martini, group: 'drinks' },
  { key: 'wine', Icon: Wine, group: 'drinks' },
  { key: 'beer', Icon: Beer, group: 'drinks' },
  // food
  { key: 'breakfast', Icon: EggFried, group: 'food' },
  { key: 'egg', Icon: Egg, group: 'food' },
  { key: 'sandwich', Icon: Sandwich, group: 'food' },
  { key: 'pizza', Icon: Pizza, group: 'food' },
  { key: 'grill', Icon: Flame, group: 'food' },
  { key: 'meat', Icon: Beef, group: 'food' },
  { key: 'chicken', Icon: Drumstick, group: 'food' },
  { key: 'fish', Icon: Fish, group: 'food' },
  { key: 'seafood', Icon: Shell, group: 'food' },
  { key: 'ham', Icon: Ham, group: 'food' },
  { key: 'salad', Icon: Salad, group: 'food' },
  { key: 'soup', Icon: Soup, group: 'food' },
  { key: 'pot', Icon: CookingPot, group: 'food' },
  { key: 'food', Icon: UtensilsCrossed, group: 'food' },
  { key: 'beans', Icon: Bean, group: 'food' },
  { key: 'bakery', Icon: Croissant, group: 'food' },
  { key: 'bread', Icon: Wheat, group: 'food' },
  { key: 'vegan', Icon: Vegan, group: 'food' },
  { key: 'veg', Icon: Carrot, group: 'food' },
  { key: 'popcorn', Icon: Popcorn, group: 'food' },
  { key: 'nuts', Icon: Nut, group: 'food' },
  // sweets and fruit
  { key: 'dessert', Icon: CakeSlice, group: 'sweets' },
  { key: 'cake', Icon: Cake, group: 'sweets' },
  { key: 'pudding', Icon: Dessert, group: 'sweets' },
  { key: 'icecream', Icon: IceCreamCone, group: 'sweets' },
  { key: 'icecup', Icon: IceCreamBowl, group: 'sweets' },
  { key: 'popsicle', Icon: Popsicle, group: 'sweets' },
  { key: 'cookie', Icon: Cookie, group: 'sweets' },
  { key: 'donut', Icon: Donut, group: 'sweets' },
  { key: 'candy', Icon: Candy, group: 'sweets' },
  { key: 'fruit', Icon: Apple, group: 'sweets' },
  { key: 'banana', Icon: Banana, group: 'sweets' },
  { key: 'cherry', Icon: Cherry, group: 'sweets' },
  { key: 'grape', Icon: Grape, group: 'sweets' },
  // special sections
  { key: 'chef', Icon: ChefHat, group: 'special' },
  { key: 'star', Icon: Star, group: 'special' },
  { key: 'new', Icon: Sparkles, group: 'special' },
  { key: 'offer', Icon: Percent, group: 'special' },
  { key: 'gift', Icon: Gift, group: 'special' },
  { key: 'kids', Icon: Baby, group: 'special' },
  { key: 'morning', Icon: Sunrise, group: 'special' },
  { key: 'night', Icon: Moon, group: 'special' },
  { key: 'other', Icon: Utensils, group: 'special' },
];

const BY_KEY = new Map(MENU_ICONS.map((entry) => [entry.key, entry.Icon]));

export const MENU_ICON_GROUPS: MenuIconGroup[] = ['drinks', 'food', 'sweets', 'special'];

export function isMenuIcon(key: string | null | undefined): key is string {
  return Boolean(key && BY_KEY.has(key));
}

export function menuIcon(key: string | null | undefined): LucideIcon {
  return (key && BY_KEY.get(key)) || Utensils;
}
