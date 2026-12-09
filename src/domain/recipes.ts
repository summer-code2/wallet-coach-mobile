import { lookupFood, sameFood } from './foods';
import { daysLeft, freshness, type PantryItem } from './pantry';

/**
 * 재료떨이 레시피 — what to cook from what is already in the kitchen.
 *
 * A fixed, hand-written book rather than a model: it works offline, costs nothing, and can
 * never suggest using an ingredient the person does not have — the ranking reads the inventory,
 * it does not imagine one. The screen labels these as 기본 레시피, never as AI output.
 *
 * Ranking is what makes it a 떨이 tool and not a cookbook: a recipe scores by how many of its
 * main ingredients are on hand, and much more by how many of those are about to go off. Tofu
 * with two days left should pull 두부조림 to the top even if 김치볶음밥 is a better match.
 */

export type Recipe = {
  id: string;
  name: string;
  emoji: string;
  minutes: number;
  /** Main ingredients, by food-dictionary name. Missing ones go on the shopping list. */
  main: string[];
  /** Nice to have; never required. */
  extra?: string[];
  /** Assumed to be in any kitchen; shown, never counted as missing. */
  seasoning: string[];
  steps: string[];
};

export const RECIPES: Recipe[] = [
  {
    id: 'kimchi-fried-rice', name: '김치볶음밥', emoji: '🍳', minutes: 15,
    main: ['김치', '밥'], extra: ['계란', '햄', '대파'], seasoning: ['식용유', '고추장', '참기름'],
    steps: ['김치와 햄을 잘게 썰어요.', '기름에 대파를 볶다가 김치·햄을 넣고 3분 볶아요.', '밥을 넣고 고추장 반 스푼과 함께 고루 볶아요.', '참기름을 두르고 계란 프라이를 올려요.'],
  },
  {
    id: 'kimchi-stew', name: '김치찌개', emoji: '🍲', minutes: 25,
    main: ['김치', '돼지고기'], extra: ['두부', '대파', '양파'], seasoning: ['고춧가루', '간장'],
    steps: ['돼지고기와 김치를 냄비에 넣고 5분 볶아요.', '물 2컵을 붓고 끓어오르면 고춧가루 1스푼을 넣어요.', '두부·양파를 넣고 10분 더 끓여요.', '대파를 넣고 간장으로 간을 맞춰요.'],
  },
  {
    id: 'doenjang-stew', name: '된장찌개', emoji: '🍲', minutes: 20,
    main: ['두부', '애호박'], extra: ['감자', '양파', '버섯', '청양고추', '대파'], seasoning: ['된장', '고춧가루'],
    steps: ['물 2컵에 된장 1.5스푼을 풀어 끓여요.', '감자를 먼저 넣고 5분, 애호박·양파·버섯을 넣어요.', '두부를 넣고 5분 더 끓여요.', '대파와 청양고추로 마무리해요.'],
  },
  {
    id: 'braised-tofu', name: '두부조림', emoji: '🥘', minutes: 15,
    main: ['두부'], extra: ['대파', '양파'], seasoning: ['간장', '고춧가루', '설탕', '식용유'],
    steps: ['두부를 1cm 두께로 썰어 물기를 빼요.', '기름 두른 팬에 앞뒤로 노릇하게 구워요.', '간장 3, 물 4, 고춧가루·설탕 1스푼씩 섞어 부어요.', '대파를 올리고 양념이 졸아들 때까지 졸여요.'],
  },
  {
    id: 'egg-roll', name: '계란말이', emoji: '🥚', minutes: 10,
    main: ['계란'], extra: ['대파', '당근', '햄', '치즈'], seasoning: ['소금', '식용유'],
    steps: ['계란 3개를 풀고 잘게 썬 채소를 섞어요.', '소금으로 간해요.', '약불 팬에 얇게 부어 반쯤 익으면 돌돌 말아요.', '남은 계란물을 이어 부으며 두툼하게 말아요.'],
  },
  {
    id: 'steamed-egg', name: '계란찜', emoji: '🥚', minutes: 10,
    main: ['계란'], extra: ['대파', '당근'], seasoning: ['소금'],
    steps: ['계란 3개에 물 1컵, 소금 약간을 섞어요.', '뚝배기에 붓고 중불에서 저어 주며 끓여요.', '몽글해지면 대파를 올리고 뚜껑 덮어 약불 3분.'],
  },
  {
    id: 'potato-stir', name: '감자볶음', emoji: '🥔', minutes: 15,
    main: ['감자'], extra: ['양파', '당근', '햄'], seasoning: ['소금', '식용유'],
    steps: ['감자를 채 썰어 찬물에 담가 전분을 빼요.', '기름에 감자를 볶다가 양파·당근을 넣어요.', '투명해지면 소금으로 간해요.'],
  },
  {
    id: 'zucchini-pancake', name: '애호박전', emoji: '🥒', minutes: 15,
    main: ['애호박', '계란'], extra: ['부침가루'], seasoning: ['소금', '식용유'],
    steps: ['애호박을 0.5cm로 동그랗게 썰고 소금을 살짝 뿌려요.', '부침가루를 묻히고 계란물을 입혀요.', '기름 두른 팬에 앞뒤로 노릇하게 부쳐요.'],
  },
  {
    id: 'veggie-pancake', name: '냉털 채소전', emoji: '🥞', minutes: 20,
    main: ['부침가루'], extra: ['애호박', '양파', '당근', '대파', '청양고추', '김치', '오징어', '새우'], seasoning: ['식용유', '간장'],
    steps: ['남은 채소를 모두 채 썰어요.', '부침가루 1컵에 물 3/4컵을 섞고 채소를 넣어요.', '기름을 넉넉히 두른 팬에 얇게 펴서 부쳐요.', '간장에 찍어 먹어요.'],
  },
  {
    id: 'bean-sprout-soup', name: '콩나물국', emoji: '🌱', minutes: 15,
    main: ['콩나물'], extra: ['대파', '마늘', '청양고추'], seasoning: ['소금', '간장'],
    steps: ['물 4컵에 콩나물을 넣고 뚜껑을 닫고 끓여요.', '끓으면 다진 마늘을 넣고 5분.', '대파·청양고추를 넣고 소금·간장으로 간해요.'],
  },
  {
    id: 'bean-sprout-bibim', name: '콩나물 비빔밥', emoji: '🍚', minutes: 15,
    main: ['콩나물', '밥'], extra: ['계란', '시금치', '당근', '애호박'], seasoning: ['고추장', '참기름'],
    steps: ['콩나물을 3분 데쳐 소금·참기름에 무쳐요.', '남은 채소는 볶거나 데쳐요.', '밥 위에 올리고 계란 프라이, 고추장, 참기름을 더해 비벼요.'],
  },
  {
    id: 'spinach-namul', name: '시금치나물', emoji: '🥬', minutes: 10,
    main: ['시금치'], extra: ['마늘'], seasoning: ['소금', '참기름'],
    steps: ['끓는 물에 소금을 넣고 시금치를 30초 데쳐요.', '찬물에 헹궈 물기를 꼭 짜요.', '다진 마늘, 소금, 참기름으로 무쳐요.'],
  },
  {
    id: 'jeyuk', name: '제육볶음', emoji: '🥩', minutes: 20,
    main: ['돼지고기', '양파'], extra: ['대파', '당근', '양배추', '청양고추'], seasoning: ['고추장', '간장', '설탕', '고춧가루'],
    steps: ['고추장 2, 간장 1, 설탕 1, 고춧가루 1을 섞어 양념을 만들어요.', '돼지고기를 양념에 10분 재워요.', '센 불에 고기를 볶다가 채소를 넣고 숨이 죽을 때까지 볶아요.'],
  },
  {
    id: 'bulgogi', name: '소불고기', emoji: '🥩', minutes: 20,
    main: ['소고기', '양파'], extra: ['대파', '당근', '버섯'], seasoning: ['간장', '설탕', '참기름'],
    steps: ['간장 3, 설탕 1.5, 참기름 1, 다진 마늘로 양념을 만들어요.', '소고기를 양념에 15분 재워요.', '채소와 함께 센 불에 볶아요.'],
  },
  {
    id: 'dakgalbi', name: '닭갈비', emoji: '🍗', minutes: 25,
    main: ['닭고기', '양배추'], extra: ['고구마', '양파', '떡', '대파', '깻잎'], seasoning: ['고추장', '간장', '설탕', '고춧가루'],
    steps: ['닭고기를 한입 크기로 썰어 고추장 양념에 재워요.', '팬에 양배추·고구마·양파를 깔고 닭을 올려요.', '뚜껑을 덮고 중불에서 15분, 중간중간 뒤적여요.', '떡과 깻잎을 넣고 5분 더 볶아요.'],
  },
  {
    id: 'chicken-stir', name: '닭가슴살 채소볶음', emoji: '🥗', minutes: 15,
    main: ['닭고기'], extra: ['브로콜리', '파프리카', '양파', '버섯'], seasoning: ['굴소스', '식용유'],
    steps: ['닭고기를 깍둑 썰어 소금·후추로 밑간해요.', '기름에 닭을 먼저 익혀요.', '채소를 넣고 굴소스 1스푼으로 볶아요.'],
  },
  {
    id: 'curry', name: '냉털 카레', emoji: '🍛', minutes: 30,
    main: ['카레가루', '감자'], extra: ['당근', '양파', '돼지고기', '닭고기', '버섯', '애호박'], seasoning: ['식용유'],
    steps: ['고기와 채소를 깍둑 썰어요.', '양파를 먼저 볶다가 고기·감자·당근을 넣어요.', '물 3컵을 붓고 15분 끓여요.', '불을 줄이고 카레가루를 풀어 5분 저어요.'],
  },
  {
    id: 'tomato-pasta', name: '토마토 파스타', emoji: '🍝', minutes: 20,
    main: ['파스타면', '토마토소스'], extra: ['양파', '버섯', '베이컨', '마늘', '새우'], seasoning: ['소금', '식용유'],
    steps: ['소금물에 면을 8분 삶아요.', '마늘·양파·베이컨을 볶다가 버섯을 넣어요.', '토마토소스를 붓고 면을 넣어 2분 볶아요.'],
  },
  {
    id: 'aglio', name: '알리오 올리오', emoji: '🍝', minutes: 15,
    main: ['파스타면', '마늘'], extra: ['청양고추', '베이컨', '새우', '브로콜리'], seasoning: ['식용유', '소금'],
    steps: ['면을 삶고 면수 반 컵을 남겨요.', '올리브유에 편마늘·고추를 약불로 볶아요.', '면과 면수를 넣고 소금으로 간하며 섞어요.'],
  },
  {
    id: 'ramen-upgrade', name: '냉털 라면', emoji: '🍜', minutes: 10,
    main: ['라면'], extra: ['계란', '대파', '콩나물', '김치', '만두', '치즈', '어묵', '햄'], seasoning: [],
    steps: ['물이 끓으면 면·스프와 함께 콩나물·김치를 넣어요.', '2분 뒤 계란과 대파를 넣어요.', '치즈는 불을 끈 뒤 올려요.'],
  },
  {
    id: 'tteokbokki', name: '떡볶이', emoji: '🍡', minutes: 20,
    main: ['떡', '어묵'], extra: ['대파', '양배추', '계란', '만두', '라면'], seasoning: ['고추장', '고춧가루', '설탕', '간장'],
    steps: ['물 2컵에 고추장 2, 고춧가루 1, 설탕 1.5, 간장 1을 풀어요.', '끓으면 떡과 어묵을 넣어요.', '양배추·대파를 넣고 국물이 걸쭉해질 때까지 졸여요.'],
  },
  {
    id: 'eomuk-stir', name: '어묵볶음', emoji: '🍢', minutes: 10,
    main: ['어묵'], extra: ['양파', '당근', '청양고추'], seasoning: ['간장', '설탕', '식용유'],
    steps: ['어묵과 양파를 길게 썰어요.', '기름에 양파를 볶다가 어묵을 넣어요.', '간장 1.5, 설탕 0.5, 물 2스푼을 넣고 졸여요.'],
  },
  {
    id: 'tuna-mayo-rice', name: '참치마요 덮밥', emoji: '🍙', minutes: 10,
    main: ['참치캔', '밥'], extra: ['계란', '양파', '깻잎'], seasoning: ['마요네즈', '간장'],
    steps: ['참치 기름을 빼고 마요네즈 2스푼과 섞어요.', '양파를 간장·설탕에 살짝 볶아요.', '밥 위에 스크램블·양파·참치마요를 올려요.'],
  },
  {
    id: 'tuna-kimchi-stew', name: '참치김치찌개', emoji: '🍲', minutes: 20,
    main: ['김치', '참치캔'], extra: ['두부', '양파', '대파'], seasoning: ['고춧가루'],
    steps: ['김치를 기름에 5분 볶아요.', '물 2컵을 붓고 끓으면 참치를 넣어요.', '두부·양파를 넣고 10분, 대파로 마무리해요.'],
  },
  {
    id: 'french-toast', name: '프렌치토스트', emoji: '🍞', minutes: 10,
    main: ['식빵', '계란', '우유'], extra: ['버터', '바나나'], seasoning: ['설탕'],
    steps: ['계란 2개에 우유 반 컵, 설탕 1스푼을 섞어요.', '식빵을 앞뒤로 충분히 적셔요.', '버터 두른 팬에 약불로 노릇하게 구워요.'],
  },
  {
    id: 'toast', name: '길거리 토스트', emoji: '🥪', minutes: 10,
    main: ['식빵', '계란', '양배추'], extra: ['햄', '치즈', '당근'], seasoning: ['케첩', '설탕'],
    steps: ['양배추·당근을 채 썰어 계란과 섞어요.', '네모나게 부쳐요.', '구운 식빵에 계란·햄·치즈를 넣고 설탕·케첩을 뿌려요.'],
  },
  {
    id: 'cabbage-stir', name: '양배추 햄볶음', emoji: '🥬', minutes: 10,
    main: ['양배추', '햄'], extra: ['양파', '당근'], seasoning: ['간장', '식용유'],
    steps: ['양배추와 햄을 먹기 좋게 썰어요.', '햄을 먼저 볶다가 양배추를 넣어요.', '숨이 죽으면 간장 1스푼으로 간해요.'],
  },
  {
    id: 'mushroom-stir', name: '버섯볶음', emoji: '🍄', minutes: 10,
    main: ['버섯'], extra: ['양파', '대파', '마늘'], seasoning: ['소금', '참기름', '식용유'],
    steps: ['버섯을 찢거나 썰어요.', '기름에 마늘과 함께 센 불로 볶아요.', '소금으로 간하고 참기름을 둘러요.'],
  },
  {
    id: 'broccoli-tofu', name: '브로콜리 두부무침', emoji: '🥦', minutes: 10,
    main: ['브로콜리', '두부'], seasoning: ['소금', '참기름'],
    steps: ['브로콜리를 1분 데쳐요.', '두부를 데쳐 물기를 짜고 으깨요.', '소금·참기름과 함께 무쳐요.'],
  },
  {
    id: 'mandu-soup', name: '만둣국', emoji: '🥟', minutes: 15,
    main: ['만두'], extra: ['떡', '계란', '대파'], seasoning: ['간장', '소금'],
    steps: ['물 4컵이 끓으면 만두와 떡을 넣어요.', '만두가 떠오르면 계란을 풀어요.', '대파를 넣고 간장·소금으로 간해요.'],
  },
  {
    id: 'mackerel', name: '고등어구이', emoji: '🐟', minutes: 15,
    main: ['고등어'], extra: ['레몬'], seasoning: ['소금', '식용유'],
    steps: ['고등어에 소금을 뿌려 10분 둬요.', '키친타월로 물기를 닦아요.', '기름 두른 팬에 껍질부터 중불로 구워요.'],
  },
  {
    id: 'salad', name: '냉털 샐러드', emoji: '🥗', minutes: 10,
    main: ['상추'], extra: ['토마토', '오이', '파프리카', '계란', '닭고기', '치즈', '아보카도', '사과'], seasoning: ['올리브유', '소금'],
    steps: ['채소를 씻어 물기를 빼고 한입 크기로 썰어요.', '삶은 계란이나 닭가슴살을 올려요.', '올리브유·소금·레몬즙으로 버무려요.'],
  },
  {
    id: 'cucumber-salad', name: '오이무침', emoji: '🥒', minutes: 10,
    main: ['오이'], extra: ['양파'], seasoning: ['고춧가루', '설탕', '소금', '참기름'],
    steps: ['오이를 어슷 썰어 소금에 10분 절여요.', '물기를 짜고 양파를 더해요.', '고춧가루·설탕·참기름으로 무쳐요.'],
  },
  {
    id: 'yogurt-bowl', name: '요거트 볼', emoji: '🥣', minutes: 5,
    main: ['요거트'], extra: ['바나나', '사과'], seasoning: [],
    steps: ['과일을 한입 크기로 썰어요.', '요거트 위에 올려 바로 먹어요.'],
  },
];

export type IngredientState = { name: string; have: PantryItem | null; urgent: boolean };

export type RecipeMatch = {
  recipe: Recipe;
  main: IngredientState[];
  extra: IngredientState[];
  /** Main ingredients the person does not have. */
  missing: string[];
  /** Owned items, main or extra, that expire within SOON_DAYS or already have. */
  rescues: PantryItem[];
  score: number;
};

const owned = (items: PantryItem[], name: string) => {
  const matches = items.filter((item) => sameFood(item.name, name));
  if (!matches.length) return null;
  /* If there are two packs of tofu, the recipe should use the one going off first. */
  return matches.reduce((a, b) => ((daysLeft(a.expires, '9999-12-31') ?? 1e9) <= (daysLeft(b.expires, '9999-12-31') ?? 1e9) ? a : b));
};

function stateOf(items: PantryItem[], name: string, today: string): IngredientState {
  const have = owned(items, name);
  const f = have ? freshness(have.expires, today) : 'none';
  return { name, have, urgent: f === 'soon' || f === 'expired' };
}

/**
 * Every recipe, scored against the inventory. Recipes with no main ingredient on hand are
 * dropped: a cookbook page you cannot start is not a 냉장고 suggestion.
 */
export function matchRecipes(items: PantryItem[], today: string): RecipeMatch[] {
  const out: RecipeMatch[] = [];
  for (const recipe of RECIPES) {
    const main = recipe.main.map((name) => stateOf(items, name, today));
    const extra = (recipe.extra ?? []).map((name) => stateOf(items, name, today));
    const haveMain = main.filter((m) => m.have).length;
    if (haveMain === 0) continue;

    const missing = main.filter((m) => !m.have).map((m) => m.name);
    const rescues = [...main, ...extra].filter((s) => s.have && s.urgent).map((s) => s.have!);
    const haveExtra = extra.filter((e) => e.have).length;

    const score =
      (haveMain / main.length) * 10 + // how close it is to cookable
      (missing.length === 0 ? 6 : 0) + // can start right now
      rescues.length * 5 + // the point of 재료떨이
      haveExtra * 1;
    out.push({ recipe, main, extra, missing, rescues, score });
  }
  return out.sort((a, b) => b.score - a.score || a.recipe.minutes - b.recipe.minutes);
}

/** The owned items a cooked recipe uses up — one of each, the soonest-expiring copy. */
export function usedBy(match: RecipeMatch): PantryItem[] {
  const used = new Map<string, PantryItem>();
  for (const s of [...match.main, ...match.extra]) if (s.have) used.set(s.have.id, s.have);
  return [...used.values()];
}

/** A shopping-list name for a missing ingredient: the dictionary's word, not the recipe's. */
export const shoppingNameOf = (name: string) => lookupFood(name)?.name ?? name;
