import type { Category, PantryItem, Place } from './pantry';
import { addDays } from './pantry-ai';

/**
 * 자주 사는 식재료 사전 — the part that lets a person add "두부" with one tap.
 *
 * Typing a date is the step that made the old add form unusable on a phone. Here a known food
 * carries its usual 보관 위치, 분류 and a conservative shelf life, so the screen can fill the
 * expiry in itself and the person only corrects it when the package says otherwise. The numbers
 * are deliberately on the short side of common guidance: being told to eat something a day
 * early wastes nothing, being told a day late does.
 *
 * Pure data and matching only — no React, no storage — so recipes, receipts and the shopping
 * list all resolve "대파" and "파" to the same thing.
 */

export type Food = {
  name: string;
  emoji: string;
  category: Category;
  place: Place;
  /** Typical days it keeps after buying. Null for things with no useful date (salt, rice). */
  shelfDays: number | null;
  unit: string;
  aliases?: string[];
  /** Pantry basics a recipe may assume — never counted as "missing". */
  staple?: boolean;
};

export const FOODS: Food[] = [
  /* 채소·과일 */
  { name: '대파', emoji: '🥬', category: 'veg', place: 'fridge', shelfDays: 10, unit: '단', aliases: ['파', '쪽파'] },
  { name: '양파', emoji: '🧅', category: 'veg', place: 'pantry', shelfDays: 21, unit: '개' },
  { name: '마늘', emoji: '🧄', category: 'veg', place: 'fridge', shelfDays: 21, unit: '봉', aliases: ['다진마늘', '다진 마늘'] },
  { name: '감자', emoji: '🥔', category: 'veg', place: 'pantry', shelfDays: 21, unit: '개' },
  { name: '고구마', emoji: '🍠', category: 'veg', place: 'pantry', shelfDays: 14, unit: '개' },
  { name: '당근', emoji: '🥕', category: 'veg', place: 'fridge', shelfDays: 14, unit: '개' },
  { name: '애호박', emoji: '🥒', category: 'veg', place: 'fridge', shelfDays: 7, unit: '개', aliases: ['호박'] },
  { name: '오이', emoji: '🥒', category: 'veg', place: 'fridge', shelfDays: 7, unit: '개' },
  { name: '양배추', emoji: '🥬', category: 'veg', place: 'fridge', shelfDays: 14, unit: '통' },
  { name: '배추', emoji: '🥬', category: 'veg', place: 'fridge', shelfDays: 14, unit: '통' },
  { name: '상추', emoji: '🥬', category: 'veg', place: 'fridge', shelfDays: 5, unit: '봉' },
  { name: '시금치', emoji: '🥬', category: 'veg', place: 'fridge', shelfDays: 4, unit: '봉' },
  { name: '콩나물', emoji: '🌱', category: 'veg', place: 'fridge', shelfDays: 4, unit: '봉', aliases: ['숙주'] },
  { name: '버섯', emoji: '🍄', category: 'veg', place: 'fridge', shelfDays: 6, unit: '팩', aliases: ['팽이버섯', '새송이버섯', '표고버섯', '느타리버섯', '양송이'] },
  { name: '청양고추', emoji: '🌶️', category: 'veg', place: 'fridge', shelfDays: 10, unit: '봉', aliases: ['고추', '풋고추'] },
  { name: '파프리카', emoji: '🫑', category: 'veg', place: 'fridge', shelfDays: 10, unit: '개', aliases: ['피망'] },
  { name: '토마토', emoji: '🍅', category: 'veg', place: 'fridge', shelfDays: 7, unit: '개', aliases: ['방울토마토'] },
  { name: '브로콜리', emoji: '🥦', category: 'veg', place: 'fridge', shelfDays: 5, unit: '개' },
  { name: '무', emoji: '🥕', category: 'veg', place: 'fridge', shelfDays: 14, unit: '개' },
  { name: '깻잎', emoji: '🌿', category: 'veg', place: 'fridge', shelfDays: 5, unit: '묶음' },
  { name: '사과', emoji: '🍎', category: 'veg', place: 'fridge', shelfDays: 21, unit: '개' },
  { name: '바나나', emoji: '🍌', category: 'veg', place: 'pantry', shelfDays: 5, unit: '송이' },
  { name: '레몬', emoji: '🍋', category: 'veg', place: 'fridge', shelfDays: 14, unit: '개' },
  { name: '아보카도', emoji: '🥑', category: 'veg', place: 'pantry', shelfDays: 4, unit: '개' },
  { name: '김치', emoji: '🥬', category: 'veg', place: 'fridge', shelfDays: 30, unit: '통', aliases: ['배추김치', '묵은지'] },

  /* 육류·수산 */
  { name: '돼지고기', emoji: '🥩', category: 'meat', place: 'fridge', shelfDays: 3, unit: '팩', aliases: ['삼겹살', '목살', '앞다리살', '돼지 앞다리', '대패삼겹살', '다짐육'] },
  { name: '소고기', emoji: '🥩', category: 'meat', place: 'fridge', shelfDays: 3, unit: '팩', aliases: ['불고기', '국거리', '차돌박이', '소불고기'] },
  { name: '닭고기', emoji: '🍗', category: 'meat', place: 'fridge', shelfDays: 2, unit: '팩', aliases: ['닭가슴살', '닭다리살', '닭', '닭다리'] },
  { name: '베이컨', emoji: '🥓', category: 'meat', place: 'fridge', shelfDays: 7, unit: '팩' },
  { name: '햄', emoji: '🥓', category: 'meat', place: 'fridge', shelfDays: 10, unit: '개', aliases: ['스팸', '소시지', '비엔나'] },
  { name: '참치캔', emoji: '🐟', category: 'meat', place: 'pantry', shelfDays: null, unit: '캔', aliases: ['참치'] },
  { name: '새우', emoji: '🦐', category: 'meat', place: 'freezer', shelfDays: 60, unit: '봉', aliases: ['냉동새우', '칵테일새우'] },
  { name: '고등어', emoji: '🐟', category: 'meat', place: 'fridge', shelfDays: 2, unit: '마리', aliases: ['생선'] },
  { name: '오징어', emoji: '🦑', category: 'meat', place: 'freezer', shelfDays: 60, unit: '마리' },
  { name: '어묵', emoji: '🍢', category: 'meat', place: 'fridge', shelfDays: 7, unit: '봉', aliases: ['오뎅'] },
  { name: '만두', emoji: '🥟', category: 'meat', place: 'freezer', shelfDays: 90, unit: '봉', aliases: ['냉동만두'] },

  /* 유제품·계란 */
  { name: '계란', emoji: '🥚', category: 'dairy', place: 'fridge', shelfDays: 21, unit: '구', aliases: ['달걀'] },
  { name: '우유', emoji: '🥛', category: 'dairy', place: 'fridge', shelfDays: 7, unit: '팩' },
  { name: '두부', emoji: '🫘', category: 'dairy', place: 'fridge', shelfDays: 5, unit: '모' },
  { name: '치즈', emoji: '🧀', category: 'dairy', place: 'fridge', shelfDays: 21, unit: '장', aliases: ['슬라이스치즈', '모짜렐라'] },
  { name: '요거트', emoji: '🥛', category: 'dairy', place: 'fridge', shelfDays: 10, unit: '개', aliases: ['요구르트'] },
  { name: '버터', emoji: '🧈', category: 'dairy', place: 'fridge', shelfDays: 60, unit: '개' },

  /* 소스·가공 */
  { name: '밥', emoji: '🍚', category: 'etc', place: 'fridge', shelfDays: 2, unit: '공기', aliases: ['햇반', '찬밥'] },
  { name: '쌀', emoji: '🌾', category: 'etc', place: 'pantry', shelfDays: null, unit: 'kg', staple: true },
  { name: '라면', emoji: '🍜', category: 'etc', place: 'pantry', shelfDays: null, unit: '봉' },
  { name: '파스타면', emoji: '🍝', category: 'etc', place: 'pantry', shelfDays: null, unit: '봉', aliases: ['스파게티', '파스타'] },
  { name: '소면', emoji: '🍜', category: 'etc', place: 'pantry', shelfDays: null, unit: '봉', aliases: ['국수'] },
  { name: '떡', emoji: '🍡', category: 'etc', place: 'fridge', shelfDays: 5, unit: '봉', aliases: ['떡볶이떡', '떡국떡'] },
  { name: '식빵', emoji: '🍞', category: 'etc', place: 'pantry', shelfDays: 4, unit: '봉', aliases: ['빵'] },
  { name: '부침가루', emoji: '🌾', category: 'sauce', place: 'pantry', shelfDays: null, unit: '봉', aliases: ['밀가루', '튀김가루'] },
  { name: '토마토소스', emoji: '🥫', category: 'sauce', place: 'pantry', shelfDays: null, unit: '병', aliases: ['파스타소스'] },
  { name: '카레가루', emoji: '🍛', category: 'sauce', place: 'pantry', shelfDays: null, unit: '봉', aliases: ['카레'] },
  { name: '고추장', emoji: '🌶️', category: 'sauce', place: 'fridge', shelfDays: null, unit: '통', staple: true },
  { name: '된장', emoji: '🥣', category: 'sauce', place: 'fridge', shelfDays: null, unit: '통', staple: true },
  { name: '간장', emoji: '🧂', category: 'sauce', place: 'pantry', shelfDays: null, unit: '병', staple: true },
  { name: '고춧가루', emoji: '🌶️', category: 'sauce', place: 'fridge', shelfDays: null, unit: '봉', staple: true },
  { name: '설탕', emoji: '🧂', category: 'sauce', place: 'pantry', shelfDays: null, unit: '봉', staple: true },
  { name: '소금', emoji: '🧂', category: 'sauce', place: 'pantry', shelfDays: null, unit: '봉', staple: true, aliases: ['후추'] },
  { name: '식용유', emoji: '🫙', category: 'sauce', place: 'pantry', shelfDays: null, unit: '병', staple: true, aliases: ['올리브유'] },
  { name: '참기름', emoji: '🫙', category: 'sauce', place: 'pantry', shelfDays: null, unit: '병', staple: true, aliases: ['들기름'] },
  { name: '마요네즈', emoji: '🫙', category: 'sauce', place: 'fridge', shelfDays: null, unit: '개', staple: true },
  { name: '케첩', emoji: '🥫', category: 'sauce', place: 'fridge', shelfDays: null, unit: '개', staple: true },
  { name: '굴소스', emoji: '🫙', category: 'sauce', place: 'fridge', shelfDays: null, unit: '병', staple: true },
];

/** The everyday tiles on the add sheet, in the order most kitchens restock them. */
export const QUICK_PICKS = [
  '계란', '우유', '두부', '대파', '양파', '감자', '당근', '애호박',
  '돼지고기', '닭고기', '콩나물', '버섯', '김치', '햄', '밥', '식빵',
];

export const normName = (name: string) => name.replace(/\s+/g, '').toLowerCase();

const INDEX = new Map<string, Food>();
for (const food of FOODS) {
  INDEX.set(normName(food.name), food);
  for (const alias of food.aliases ?? []) INDEX.set(normName(alias), food);
}

/**
 * Resolves what a person typed (or a receipt said) to a known food.
 *
 * Exact name or alias first; then the longest known word contained in the text, so "서울우유 1L"
 * and "국산 콩두부" still land. A short alias such as "무" or "파" is only accepted as an exact
 * match — as a substring it would claim "무말랭이" and "파스타".
 */
export function lookupFood(text: string): Food | null {
  const key = normName(text);
  if (!key) return null;
  const exact = INDEX.get(key);
  if (exact) return exact;

  let best: { food: Food; length: number } | null = null;
  for (const [word, food] of INDEX) {
    if (word.length < 2 || !key.includes(word)) continue;
    if (!best || word.length > best.length) best = { food, length: word.length };
  }
  return best?.food ?? null;
}

/** The emoji for any item name, with a neutral plate when the food is unknown. */
export const emojiOf = (name: string) => lookupFood(name)?.emoji ?? '🍽️';

/** Whether two names mean the same food — "파" on a recipe and "대파" in the fridge. */
export function sameFood(a: string, b: string): boolean {
  if (normName(a) === normName(b)) return true;
  const fa = lookupFood(a);
  const fb = lookupFood(b);
  return Boolean(fa && fb && fa.name === fb.name);
}

/** Up to `limit` known foods whose name starts with, then contains, the text. */
export function suggestFoods(text: string, limit = 6): Food[] {
  const key = normName(text);
  if (!key) return [];
  const starts: Food[] = [];
  const contains: Food[] = [];
  for (const food of FOODS) {
    const names = [food.name, ...(food.aliases ?? [])].map(normName);
    if (names.some((n) => n.startsWith(key))) starts.push(food);
    else if (names.some((n) => n.includes(key))) contains.push(food);
  }
  return [...starts, ...contains].slice(0, limit);
}

export type NewItem = Omit<PantryItem, 'id' | 'addedAt'>;

/** A typed or bought name as an inventory item, filled from the dictionary. */
export function itemFromName(name: string, today: string): NewItem {
  const food = lookupFood(name);
  return {
    name: name.trim(),
    quantity: 1,
    unit: food?.unit ?? '개',
    place: food?.place ?? 'fridge',
    category: food?.category ?? 'etc',
    expires: food?.shelfDays ? addDays(today, food.shelfDays) : null,
  };
}

/**
 * 조사 for a word: josa('두부', '을', '를') → '를'. Decided by the final consonant, so "비빔밥으로"
 * and "된장찌개로" both read naturally; 로/으로 also treats a final ㄹ as no 받침, as Korean does.
 */
export function josa(word: string, withFinal: string, withoutFinal: string): string {
  const code = word.trim().charCodeAt(word.trim().length - 1) - 0xac00;
  if (code < 0 || code > 11171) return withoutFinal;
  const final = code % 28;
  if (withFinal === '으로') return final === 0 || final === 8 ? withoutFinal : withFinal;
  return final === 0 ? withoutFinal : withFinal;
}
