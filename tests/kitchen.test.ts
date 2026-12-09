import { describe, expect, it } from 'vitest';
import { itemFromName, lookupFood, sameFood, suggestFoods } from '../src/domain/foods';
import { addToShopping, consumeOne, dBadge, formatDay, groupByFreshness, type PantryItem } from '../src/domain/pantry';
import { matchRecipes, RECIPES, usedBy } from '../src/domain/recipes';
import { FOODS } from '../src/domain/foods';

const TODAY = '2026-11-24';
let n = 0;
const item = (name: string, expires: string | null, quantity = 1): PantryItem => ({
  id: `${name}-${(n += 1)}`,
  name,
  quantity,
  unit: '개',
  place: 'fridge',
  category: 'etc',
  expires,
  addedAt: TODAY,
});

describe('food dictionary', () => {
  it('resolves names, aliases and receipt-style text', () => {
    expect(lookupFood('두부')?.name).toBe('두부');
    expect(lookupFood('달걀')?.name).toBe('계란');
    expect(lookupFood('삼겹살')?.name).toBe('돼지고기');
    expect(lookupFood('서울우유 1L')?.name).toBe('우유');
    expect(lookupFood('국산 콩두부')?.name).toBe('두부');
  });

  it('does not let a one-letter alias claim a longer word', () => {
    expect(lookupFood('파스타')?.name).toBe('파스타면');
    expect(lookupFood('무말랭이')).toBeNull();
    expect(lookupFood('파')?.name).toBe('대파');
  });

  it('treats 파 and 대파 as the same food, and 두부 and 우유 as different', () => {
    expect(sameFood('파', '대파')).toBe(true);
    expect(sameFood('두부', '우유')).toBe(false);
  });

  it('fills a new item from the dictionary, with the expiry computed from today', () => {
    expect(itemFromName('두부', TODAY)).toMatchObject({ unit: '모', place: 'fridge', category: 'dairy', expires: '2026-11-29' });
    expect(itemFromName('간장', TODAY).expires).toBeNull();
    expect(itemFromName('수제 피클', TODAY)).toMatchObject({ unit: '개', place: 'fridge', expires: null });
  });

  it('suggests prefix matches before contains matches', () => {
    expect(suggestFoods('버')[0].name).toBe('버섯');
    expect(suggestFoods('')).toEqual([]);
  });

  it('every recipe ingredient is a known food', () => {
    for (const r of RECIPES) for (const name of [...r.main, ...(r.extra ?? [])]) expect(lookupFood(name), `${r.name}: ${name}`).not.toBeNull();
    expect(new Set(FOODS.map((f) => f.name)).size).toBe(FOODS.length);
  });
});

describe('재료떨이 ranking', () => {
  it('never suggests a recipe with none of its main ingredients', () => {
    const matches = matchRecipes([item('계란', '2026-12-10')], TODAY);
    expect(matches.length).toBeGreaterThan(0);
    for (const m of matches) expect(m.main.some((s) => s.have)).toBe(true);
  });

  it('puts the recipe that rescues an expiring item above a merely complete one', () => {
    const items = [item('두부', '2026-11-25'), item('김치', '2027-01-01'), item('밥', '2026-12-30')];
    const [first] = matchRecipes(items, TODAY);
    expect(first.rescues.map((r) => r.name)).toContain('두부');
  });

  it('lists what is missing and what can be cooked right now', () => {
    const items = [item('김치', '2027-01-01'), item('밥', '2026-11-26')];
    const fried = matchRecipes(items, TODAY).find((m) => m.recipe.id === 'kimchi-fried-rice')!;
    expect(fried.missing).toEqual([]);
    const stew = matchRecipes(items, TODAY).find((m) => m.recipe.id === 'kimchi-stew')!;
    expect(stew.missing).toEqual(['돼지고기']);
  });

  it('matches by alias, and uses the soonest-expiring copy when there are two', () => {
    const late = item('두부', '2026-12-05');
    const early = item('두부', '2026-11-25');
    const m = matchRecipes([item('달걀', null), late, early], TODAY).find((x) => x.recipe.id === 'braised-tofu')!;
    expect(m.main[0].have?.id).toBe(early.id);
    expect(matchRecipes([item('달걀', null)], TODAY).some((x) => x.recipe.id === 'egg-roll')).toBe(true);
  });

  it('cooking uses one of each owned ingredient', () => {
    const items = [item('김치', null), item('밥', null), item('계란', null, 10)];
    const m = matchRecipes(items, TODAY).find((x) => x.recipe.id === 'kimchi-fried-rice')!;
    expect(usedBy(m).map((u) => u.name).sort()).toEqual(['계란', '김치', '밥'].sort());
  });
});

describe('eating and shopping', () => {
  it('consumes one at a time, and reports when it ran out', () => {
    const eggs = item('계란', null, 2);
    const once = consumeOne([eggs], eggs.id);
    expect(once.items[0].quantity).toBe(1);
    expect(once.ranOut).toBeNull();
    const twice = consumeOne(once.items, eggs.id);
    expect(twice.items).toEqual([]);
    expect(twice.ranOut?.name).toBe('계란');
  });

  it('records why something is on the list, and still refuses duplicates', () => {
    const list = addToShopping([], '두부', 'a', 'recipe', '된장찌개');
    expect(list[0]).toMatchObject({ source: 'recipe', note: '된장찌개' });
    expect(addToShopping(list, ' 두부 ', 'b')).toBe(list);
  });

  it('groups the fridge by urgency in reading order', () => {
    const groups = groupByFreshness([item('a', null), item('b', '2026-12-30'), item('c', '2026-11-25'), item('d', '2026-11-20')], TODAY);
    expect(groups.map((g) => g.key)).toEqual(['expired', 'soon', 'ok', 'none']);
  });

  it('words dates the way the screen shows them', () => {
    expect(dBadge('2026-11-24', TODAY)).toBe('D-DAY');
    expect(dBadge('2026-11-27', TODAY)).toBe('D-3');
    expect(dBadge('2026-11-22', TODAY)).toBe('D+2');
    expect(formatDay('2026-11-28')).toBe('11월 28일 (토)');
  });
});

describe('조사', () => {
  it('picks the particle from the final consonant', async () => {
    const { josa } = await import('../src/domain/foods');
    expect(josa('두부', '을', '를')).toBe('를');
    expect(josa('애호박', '을', '를')).toBe('을');
    expect(josa('콩나물 비빔밥', '으로', '로')).toBe('으로');
    expect(josa('된장찌개', '으로', '로')).toBe('로');
    expect(josa('어묵볶음', '으로', '로')).toBe('으로');
    expect(josa('계란말', '으로', '로')).toBe('로');
  });
});
