import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useLocalSearchParams } from 'expo-router';
import { Pressable, TextInput, View } from 'react-native';
import { TabPage } from '@/ui/Screen';
import { Txt } from '@/ui/Text';
import { Icon } from '@/ui/Icon';
import { noFocusRing } from '@/ui/Field';
import { Button } from '@/ui/Button';
import { Card, CheckMark, DBadge, Fab, FoodTile, FRESH, SectionHead, SegmentTabs, Tag, Toast } from '@/ui/Kitchen';
import { AddItemSheet } from '@/ui/kitchen/AddItemSheet';
import { ItemSheet } from '@/ui/kitchen/ItemSheet';
import { RecipeSheet } from '@/ui/kitchen/RecipeSheet';
import { ReceiptSheet, WeekPlanSection } from '@/ui/PantryAi';
import { remindersAllowed, syncReminders } from '@/native/reminders';
import { emojiOf, FOODS, josa, lookupFood, QUICK_PICKS, sameFood } from '@/domain/foods';
import {
  attention,
  CATEGORIES,
  formatDay,
  freshness,
  groupByFreshness,
  PLACES,
  todayISO,
  type PantryItem,
  type PantryState,
  type Place,
  type ShoppingItem,
} from '@/domain/pantry';
import { matchRecipes, shoppingNameOf, usedBy, type RecipeMatch } from '@/domain/recipes';
import { usePantry } from '@/state/pantry';
import { useSession } from '@/state/session';
import { useCoach } from '@/state/coach';
import { CookChallengeCard, FoodSplit } from '@/ui/CoachBits';
import { challengeProgress, foodReport, recommendChallenges, type Challenge } from '@/domain/coach';
import { won } from '@/domain/format';
import { color, radius, space, type } from '@/theme/tokens';

/**
 * 냉장고 — one loop in three views: what I have (and what is about to go off), what I can cook
 * from it, and what to buy.
 *
 *   장보기 ✓ → 냉장고에 넣기 → D-day 관리 → 재료떨이 레시피 → 다 먹음 → 장보기
 *
 * Every step hands its result to the next one instead of asking the person to carry it: a
 * ticked shopping item moves into the fridge with its usual shelf life, a cooked recipe takes
 * its ingredients out, and whatever runs out is already on the next list. Destructive taps act
 * immediately and offer 되돌리기, rather than asking first.
 */

type View3 = 'fridge' | 'recipes' | 'shopping';
type ToastState = { message: string; undo?: PantryState } | null;

export default function FridgeRoute() {
  const pantry = usePantry();
  const today = todayISO();
  const [tab, setTab] = useState<View3>('fridge');
  /* The 코치 tab links straight to a view — "냉장고 재료로 만들 요리 보기" opens on 레시피. */
  const params = useLocalSearchParams<{ view?: string }>();
  useEffect(() => {
    if (params.view === 'recipes' || params.view === 'shopping' || params.view === 'fridge') setTab(params.view);
  }, [params.view]);

  /* What the coach knows about food money. All null until a statement is uploaded, in which
     case the kitchen works exactly as before, just without the money context. */
  const { inPeriod } = useSession();
  const coach = useCoach();
  const food = useMemo(() => foodReport(inPeriod), [inPeriod]);
  const cookChallenge: Challenge = useMemo(
    () =>
      recommendChallenges(inPeriod).find((c) => c.id === 'cook') ?? {
        id: 'cook',
        kind: 'cook',
        emoji: '🍳',
        title: '집밥 주 3번',
        reason: '',
        target: 3,
        baseline: 0,
        monthlySaving: 0,
      },
    [inPeriod],
  );
  const cookJoined = coach.joined.includes('cook');
  const cookProgress = useMemo(
    () => challengeProgress(cookChallenge, inPeriod, pantry.cooked.map((c) => c.date), today),
    [cookChallenge, inPeriod, pantry.cooked, today],
  );
  const [adding, setAdding] = useState(false);
  const [receiptOpen, setReceiptOpen] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [recipe, setRecipe] = useState<RecipeMatch | null>(null);
  const [toast, setToast] = useState<ToastState>(null);

  const recipes = useMemo(() => matchRecipes(pantry.items, today), [pantry.items, today]);
  const openItem = pantry.items.find((i) => i.id === openId) ?? null;
  const toBuy = pantry.shopping.filter((s) => !s.done).length;

  const act = useCallback(
    (message: string, fn: () => void) => {
      const undo = pantry.snapshot();
      fn();
      setToast({ message, undo });
    },
    [pantry],
  );
  const hideToast = useCallback(() => setToast(null), []);

  const openRecipe = (m: RecipeMatch) => {
    setOpenId(null);
    setRecipe(m);
  };

  return (
    <View style={{ flex: 1, backgroundColor: color.canvas }}>
      <TabPage title="냉장고">
        <SegmentTabs<View3>
          value={tab}
          onChange={setTab}
          options={[
            { value: 'fridge', label: '재료' },
            { value: 'recipes', label: '레시피' },
            { value: 'shopping', label: '장바구니', badge: toBuy || undefined },
          ]}
        />

        {tab === 'fridge' ? (
          <FridgeView
            items={pantry.items}
            ready={pantry.ready}
            today={today}
            recipes={recipes}
            onOpen={(item) => setOpenId(item.id)}
            onAdd={() => setAdding(true)}
            onRecipe={openRecipe}
            onSeeRecipes={() => setTab('recipes')}
            onConsume={(item) =>
              act(item.quantity > 1 ? `${item.name} 하나 먹었어요` : `${item.name} 다 먹어서 장바구니에 담았어요`, () => pantry.consume(item.id))
            }
          />
        ) : tab === 'recipes' ? (
          <RecipesView
            recipes={recipes}
            today={today}
            empty={pantry.items.length === 0}
            onOpen={openRecipe}
            onAdd={() => setAdding(true)}
            coachCard={
              food || cookJoined ? (
                <CookChallengeCard
                  challenge={cookChallenge}
                  progress={cookProgress}
                  food={food}
                  joined={cookJoined}
                  onJoin={() => coach.toggleChallenge('cook')}
                />
              ) : null
            }
          />
        ) : (
          <ShoppingView
            items={pantry.items}
            shopping={pantry.shopping}
            onAdd={(name) => pantry.addShopping(name)}
            onToggle={pantry.toggleShopping}
            onRemove={(s) => act(`${s.name} 지웠어요`, () => pantry.removeShopping(s.id))}
            onStock={() => {
              const undo = pantry.snapshot();
              const n = pantry.stockBought();
              if (n) setToast({ message: `${n}개를 냉장고에 넣었어요. 유통기한도 채워 뒀어요`, undo });
            }}
            onQueueAi={(names) => names.forEach((n) => pantry.addShopping(n, 'ai'))}
            foodCard={
              food ? (
                <Card style={{ gap: space.md }}>
                  <View style={{ gap: 2 }}>
                    <Txt variant="caption" tone="muted">
                      코치가 본 이번 달 식비
                    </Txt>
                    <Txt variant="title">{won(food.total)}</Txt>
                  </View>
                  <FoodSplit food={food} />
                  {food.deliveryUnit ? (
                    <Txt variant="caption" tone="muted">
                      배달 한 번(평균 {won(food.deliveryUnit)})이면 장바구니 며칠 치예요. 필요한 것만 담아 보세요.
                    </Txt>
                  ) : null}
                </Card>
              ) : null
            }
          />
        )}

        {/* Room for the floating button over the last row. */}
        <View style={{ height: 64 }} />
      </TabPage>

      {tab !== 'shopping' ? <Fab label="재료 넣기" onPress={() => setAdding(true)} /> : null}

      <AddItemSheet
        open={adding}
        onClose={() => setAdding(false)}
        onReceipt={() => {
          setAdding(false);
          setReceiptOpen(true);
        }}
        onAdd={(items) => act(items.length === 1 ? `${items[0].name} 넣었어요` : `${items.length}개 넣었어요`, () => pantry.addMany(items))}
      />
      <ReceiptSheet open={receiptOpen} onClose={() => setReceiptOpen(false)} onAdd={(found) => act(`영수증에서 ${found.length}개 넣었어요`, () => pantry.addMany(found))} />

      <ItemSheet
        item={openItem}
        today={today}
        recipes={recipes}
        onClose={() => setOpenId(null)}
        onChange={(patch) => openItem && pantry.update(openItem.id, patch)}
        onConsume={() => openItem && act(`${openItem.name} 하나 먹었어요`, () => pantry.consume(openItem.id))}
        onFinish={() => {
          if (!openItem) return;
          setOpenId(null);
          act(`${openItem.name} 다 먹어서 장바구니에 담았어요`, () => pantry.finish(openItem.id));
        }}
        onDiscard={() => {
          if (!openItem) return;
          setOpenId(null);
          act(`${openItem.name} 버렸어요`, () => pantry.remove(openItem.id));
        }}
        onRecipe={openRecipe}
      />

      <RecipeSheet
        match={recipe}
        today={today}
        onClose={() => setRecipe(null)}
        onShop={(names) => {
          const r = recipe;
          setRecipe(null);
          act(`${names.length}개 장바구니에 담았어요`, () => names.forEach((n) => pantry.addShopping(shoppingNameOf(n), 'recipe', r?.recipe.name)));
        }}
        onCook={() => {
          if (!recipe) return;
          const used = usedBy(recipe);
          const name = recipe.recipe.name;
          setRecipe(null);
          act(`${name} 완성! 재료 ${used.length}개를 뺐어요`, () => pantry.cook(used.map((u) => u.id), name));
        }}
      />

      <Toast
        message={toast?.message ?? null}
        actionLabel={toast?.undo ? '되돌리기' : undefined}
        onAction={() => {
          if (toast?.undo) pantry.restore(toast.undo);
          setToast(null);
        }}
        onHide={hideToast}
      />
    </View>
  );
}

/* ------------------------------------------------------------------ */
/* 재고                                                                */
/* ------------------------------------------------------------------ */

const PLACE_EMOJI: Record<Place, string> = { fridge: '❄️', freezer: '🧊', pantry: '🏠' };

function FridgeView({
  items,
  ready,
  today,
  recipes,
  onOpen,
  onAdd,
  onRecipe,
  onSeeRecipes,
  onConsume,
}: {
  items: PantryItem[];
  ready: boolean;
  today: string;
  recipes: RecipeMatch[];
  onOpen: (item: PantryItem) => void;
  onAdd: () => void;
  onRecipe: (m: RecipeMatch) => void;
  onSeeRecipes: () => void;
  onConsume: (item: PantryItem) => void;
}) {
  const [place, setPlace] = useState<Place | 'all'>('all');
  const alerts = attention(items, today);
  const visible = items.filter((i) => place === 'all' || i.place === place);
  const groups = groupByFreshness(visible, today);
  const rescue = recipes.find((r) => r.rescues.length > 0);

  if (ready && items.length === 0) {
    return (
      <Card style={{ alignItems: 'center', paddingVertical: space.section, gap: space.md }}>
        <Txt style={{ fontSize: 56, lineHeight: 66 }}>🧺</Txt>
        <Txt variant="title" center>
          냉장고가 비어 있어요
        </Txt>
        <Txt variant="body" tone="muted" center>
          장 본 재료를 넣으면 유통기한을 챙기고{'\n'}남은 재료로 만들 요리를 알려 드려요.
        </Txt>
        <Button label="첫 재료 넣기" onPress={onAdd} style={{ marginTop: space.sm, minWidth: 180 }} />
      </Card>
    );
  }

  const urgent = items.filter((i) => ['expired', 'soon'].includes(freshness(i.expires, today)));
  const headline =
    alerts.expired + alerts.soon === 0
      ? '모두 신선해요 👍'
      : `${urgent.slice(0, 2).map((i) => i.name).join(', ')}${urgent.length > 2 ? ` 외 ${urgent.length - 2}개` : ''}부터 드세요`;

  return (
    <>
      <Card style={{ gap: space.base }}>
        <View style={{ gap: 2 }}>
          <Txt variant="caption" tone="muted">
            {formatDay(today)} 오늘의 냉장고
          </Txt>
          <Txt variant="title">{headline}</Txt>
        </View>
        <View style={{ flexDirection: 'row', gap: space.sm }}>
          <Stat label="기한 지남" value={alerts.expired} fg={FRESH.expired.fg} bg={FRESH.expired.bg} />
          <Stat label="3일 안에" value={alerts.soon} fg={FRESH.soon.fg} bg={FRESH.soon.bg} />
          <Stat label="전체" value={items.length} fg={color.ink} bg={color.sunken} />
        </View>
        {rescue ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => onRecipe(rescue)}
            style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md, borderRadius: radius.md, backgroundColor: pressed ? color.brandEdge : color.brandSoft })}
          >
            <Txt style={{ fontSize: 26, lineHeight: 32 }}>{rescue.recipe.emoji}</Txt>
            <View style={{ flex: 1 }}>
              <Txt variant="label" tone="brand">
                재료떨이 추천
              </Txt>
              <Txt variant="bodyStrong">
                {rescue.recipe.name}
                {josa(rescue.recipe.name, '으로', '로')} {rescue.rescues.map((r) => r.name).join(', ')} 구하기
              </Txt>
            </View>
            <Icon name="chevronRight" size={18} tint={color.brand} />
          </Pressable>
        ) : recipes.length ? (
          <Pressable accessibilityRole="button" onPress={onSeeRecipes} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            <Txt variant="bodyStrong" tone="brand">
              지금 재료로 만들 수 있는 요리 {recipes.filter((r) => !r.missing.length).length}개 보기
            </Txt>
            <Icon name="chevronRight" size={16} tint={color.brand} />
          </Pressable>
        ) : null}
      </Card>

      <View style={{ flexDirection: 'row', gap: space.sm }}>
        {([{ value: 'all', label: '전체' }, ...PLACES] as { value: Place | 'all'; label: string }[]).map((p) => {
          const on = p.value === place;
          const n = p.value === 'all' ? items.length : items.filter((i) => i.place === p.value).length;
          return (
            <Pressable
              key={p.value}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              onPress={() => setPlace(p.value)}
              style={{ paddingHorizontal: 14, minHeight: 36, borderRadius: radius.pill, justifyContent: 'center', backgroundColor: on ? color.ink : color.surface }}
            >
              <Txt variant="label" tone={on ? 'onDark' : 'ink'}>
                {p.value !== 'all' ? `${PLACE_EMOJI[p.value]} ` : ''}
                {p.label} {n}
              </Txt>
            </Pressable>
          );
        })}
      </View>

      {groups.length === 0 ? (
        <Txt variant="body" tone="muted" center style={{ paddingVertical: space.xl }}>
          여기에는 아직 재료가 없어요
        </Txt>
      ) : (
        groups.map((g) => (
          <View key={g.key} style={{ gap: space.sm }}>
            <SectionHead title={g.title} count={g.items.length} />
            <View style={{ backgroundColor: color.surface, borderRadius: radius.lg, overflow: 'hidden' }}>
              {g.items.map((item, idx) => (
                <ItemRow key={item.id} item={item} today={today} first={idx === 0} onPress={() => onOpen(item)} onConsume={() => onConsume(item)} />
              ))}
            </View>
          </View>
        ))
      )}

      <RemindersCard items={items} />
    </>
  );
}

function Stat({ label, value, fg, bg }: { label: string; value: number; fg: string; bg: string }) {
  return (
    <View style={{ flex: 1, backgroundColor: bg, borderRadius: radius.md, paddingVertical: space.md, alignItems: 'center', gap: 2 }}>
      <Txt style={[type.figure, { color: fg }]}>{value}</Txt>
      <Txt variant="caption" style={{ color: fg }}>
        {label}
      </Txt>
    </View>
  );
}

function ItemRow({
  item,
  today,
  first,
  onPress,
  onConsume,
}: {
  item: PantryItem;
  today: string;
  first: boolean;
  onPress: () => void;
  onConsume: () => void;
}) {
  const f = freshness(item.expires, today);
  const placeLabel = PLACES.find((p) => p.value === item.place)?.label;
  const [, m, d] = (item.expires ?? '').split('-').map(Number);
  /* Two siblings rather than a button inside a button: the row opens the item, the pill eats one. */
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', borderTopWidth: first ? 0 : 1, borderTopColor: color.hairline, paddingRight: space.base }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${item.name}, ${item.quantity}${item.unit}`}
        onPress={onPress}
        style={({ pressed }) => ({
          flex: 1,
          flexDirection: 'row',
          alignItems: 'center',
          gap: space.md,
          paddingLeft: space.base,
          paddingRight: space.sm,
          paddingVertical: space.md,
          opacity: pressed ? 0.6 : 1,
        })}
      >
        <FoodTile emoji={emojiOf(item.name)} tone={f} />
        <View style={{ flex: 1, gap: 2 }}>
          <Txt variant="bodyStrong" numberOfLines={1}>
            {item.name}
          </Txt>
          <Txt variant="caption" tone="muted" numberOfLines={1}>
            {item.quantity}
            {item.unit} · {placeLabel}
            {item.expires ? ` · ~${m}/${d}` : ''}
          </Txt>
        </View>
        <DBadge expires={item.expires} today={today} tone={f} />
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={item.quantity > 1 ? `${item.name} 하나 먹음` : `${item.name} 다 먹음`}
        hitSlop={8}
        onPress={onConsume}
        style={({ pressed }) => ({ paddingHorizontal: 12, height: 34, borderRadius: 17, backgroundColor: pressed ? color.brandEdge : color.brandSoft, alignItems: 'center', justifyContent: 'center' })}
      >
        <Txt variant="label" tone="brand">
          먹음
        </Txt>
      </Pressable>
    </View>
  );
}

function RemindersCard({ items }: { items: PantryItem[] }) {
  const [on, setOn] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    void remindersAllowed().then((v) => live && setOn(v));
    return () => {
      live = false;
    };
  }, []);
  const turnOn = async () => {
    const result = await syncReminders(items, { askPermission: true });
    if (result.ok) {
      setOn(true);
      setNote(null);
    } else
      setNote(
        result.reason === 'web'
          ? '알림은 폰 앱에서만 켤 수 있어요.'
          : result.reason === 'denied'
            ? '알림 권한이 꺼져 있어요. 설정에서 허용해 주세요.'
            : '알림을 켜지 못했어요. 잠시 후 다시 시도해 주세요.',
      );
  };
  return (
    <Card style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
      <Txt style={{ fontSize: 26, lineHeight: 32 }}>🔔</Txt>
      <View style={{ flex: 1, gap: 2 }}>
        <Txt variant="bodyStrong">유통기한 알림</Txt>
        <Txt variant="caption" tone="muted">
          {note ?? (on ? '매일 아침 9시, 임박한 재료가 있을 때만 알려 드려요' : '임박한 재료가 있는 날 아침 9시에 알려 드려요')}
        </Txt>
      </View>
      {on ? <Tag label="켜짐" fg="#0B7A55" bg="#E2F5EC" /> : <Button label="켜기" kind="secondary" onPress={() => void turnOn()} style={{ minHeight: 36, paddingVertical: 6 }} />}
    </Card>
  );
}

/* ------------------------------------------------------------------ */
/* 레시피                                                              */
/* ------------------------------------------------------------------ */

function RecipesView({
  recipes,
  today,
  empty,
  onOpen,
  onAdd,
  coachCard,
}: {
  recipes: RecipeMatch[];
  today: string;
  empty: boolean;
  onOpen: (m: RecipeMatch) => void;
  onAdd: () => void;
  coachCard: ReactNode;
}) {
  const [filter, setFilter] = useState<'best' | 'ready'>('best');
  const list = filter === 'ready' ? recipes.filter((r) => r.missing.length === 0) : recipes;
  const ready = recipes.filter((r) => r.missing.length === 0).length;

  if (empty || recipes.length === 0) {
    return (
      <>
      {coachCard}
      <Card style={{ alignItems: 'center', paddingVertical: space.section, gap: space.md }}>
        <Txt style={{ fontSize: 56, lineHeight: 66 }}>👩‍🍳</Txt>
        <Txt variant="title" center>
          재료를 넣으면 요리를 추천해 드려요
        </Txt>
        <Txt variant="body" tone="muted" center>
          곧 상하는 재료를 먼저 쓰는 레시피가 위로 올라와요.
        </Txt>
        <Button label="재료 넣기" onPress={onAdd} style={{ marginTop: space.sm, minWidth: 180 }} />
      </Card>
      </>
    );
  }

  return (
    <>
      {coachCard}
      <View style={{ gap: 4 }}>
        <Txt variant="title">남은 재료로 뭐 해 먹지?</Txt>
        <Txt variant="caption" tone="muted">
          곧 상하는 재료를 많이 쓰는 요리부터 보여 드려요
        </Txt>
      </View>
      <View style={{ flexDirection: 'row', gap: space.sm }}>
        {[
          { v: 'best' as const, l: '🛟 떨이 추천순' },
          { v: 'ready' as const, l: `✅ 바로 가능 ${ready}` },
        ].map((o) => (
          <Pressable
            key={o.v}
            accessibilityRole="button"
            accessibilityState={{ selected: filter === o.v }}
            onPress={() => setFilter(o.v)}
            style={{ paddingHorizontal: 14, minHeight: 36, borderRadius: radius.pill, justifyContent: 'center', backgroundColor: filter === o.v ? color.ink : color.surface }}
          >
            <Txt variant="label" tone={filter === o.v ? 'onDark' : 'ink'}>
              {o.l}
            </Txt>
          </Pressable>
        ))}
      </View>

      {list.length === 0 ? (
        <Txt variant="body" tone="muted" center style={{ paddingVertical: space.xl }}>
          재료가 다 있는 요리는 아직 없어요. 추천순에서 한두 개만 사면 되는 요리를 확인해 보세요.
        </Txt>
      ) : (
        list.map((m, i) => <RecipeCard key={m.recipe.id} m={m} today={today} hero={i === 0 && m.rescues.length > 0} onPress={() => onOpen(m)} />)
      )}
    </>
  );
}

function RecipeCard({ m, today, hero, onPress }: { m: RecipeMatch; today: string; hero: boolean; onPress: () => void }) {
  const owned = [...m.main, ...m.extra].filter((s) => s.have);
  return (
    <Card onPress={onPress} style={{ gap: space.md, ...(hero ? { borderWidth: 2, borderColor: '#F3C77A' } : null) }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
        <View style={{ width: 56, height: 56, borderRadius: 18, backgroundColor: hero ? '#FFF1DC' : color.sunken, alignItems: 'center', justifyContent: 'center' }}>
          <Txt style={{ fontSize: 30, lineHeight: 36 }}>{m.recipe.emoji}</Txt>
        </View>
        <View style={{ flex: 1, gap: 4 }}>
          {hero ? <Tag label="오늘의 재료떨이" fg="#7A4300" bg="#FFF1DC" /> : null}
          <Txt variant="heading">{m.recipe.name}</Txt>
          <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
            <Tag label={`⏱ ${m.recipe.minutes}분`} />
            {m.missing.length === 0 ? <Tag label="바로 가능" fg="#0B7A55" bg="#E2F5EC" /> : <Tag label={`${m.missing.length}개 부족`} />}
            {m.rescues.length ? <Tag label={`🛟 떨이 ${m.rescues.length}`} fg="#7A4300" bg="#FFF1DC" /> : null}
          </View>
        </View>
        <Icon name="chevronRight" size={18} tint={color.inkFaint} />
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        {owned.map((s) => {
          const f = freshness(s.have!.expires, today);
          return (
            <View key={s.name} style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.pill, backgroundColor: f === 'expired' || f === 'soon' ? FRESH[f].bg : '#E2F5EC' }}>
              <Txt variant="label" style={{ color: f === 'expired' || f === 'soon' ? FRESH[f].fg : '#0B7A55' }}>
                ✓ {s.name}
              </Txt>
            </View>
          );
        })}
        {m.missing.map((name) => (
          <View key={name} style={{ paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.pill, borderWidth: 1, borderStyle: 'dashed', borderColor: color.hairlineStrong }}>
            <Txt variant="label" tone="faint">
              + {name}
            </Txt>
          </View>
        ))}
      </View>
    </Card>
  );
}

/* ------------------------------------------------------------------ */
/* 장보기                                                              */
/* ------------------------------------------------------------------ */

const SOURCE_TAG: Record<string, { label: string; fg: string; bg: string }> = {
  finished: { label: '다 먹음', fg: color.inkMuted, bg: color.sunken },
  ai: { label: '✨ AI 추천', fg: '#6B3FB5', bg: '#F1EAFB' },
};

function ShoppingView({
  items,
  shopping,
  onAdd,
  onToggle,
  onRemove,
  onStock,
  onQueueAi,
  foodCard,
}: {
  items: PantryItem[];
  shopping: ShoppingItem[];
  onAdd: (name: string) => void;
  onToggle: (id: string) => void;
  onRemove: (s: ShoppingItem) => void;
  onStock: () => void;
  onQueueAi: (names: string[]) => void;
  foodCard: ReactNode;
}) {
  const [text, setText] = useState('');
  const todo = shopping.filter((s) => !s.done);
  const done = shopping.filter((s) => s.done);

  const submit = () => {
    if (!text.trim()) return;
    onAdd(text.trim());
    setText('');
  };

  /* Staples that are neither in the fridge nor already on the list. */
  const ideas = QUICK_PICKS.filter(
    (name) => !items.some((i) => sameFood(i.name, name)) && !shopping.some((s) => sameFood(s.name, name)),
  ).slice(0, 8);

  /* Grouped by aisle, the way a list is walked in a 마트. */
  const byCategory = CATEGORIES.map((c) => ({
    ...c,
    list: todo.filter((s) => (lookupFood(s.name)?.category ?? 'etc') === c.value),
  })).filter((g) => g.list.length);

  return (
    <>
      {foodCard}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, backgroundColor: color.surface, borderRadius: radius.lg, paddingLeft: space.base, paddingRight: 6, paddingVertical: 6 }}>
        <TextInput
          value={text}
          onChangeText={setText}
          onSubmitEditing={submit}
          returnKeyType="done"
          placeholder="살 것 추가 · 예: 우유"
          placeholderTextColor={color.inkFaint}
          accessibilityLabel="살 것"
          style={[type.read, { flex: 1, color: color.ink, minHeight: 40, paddingVertical: 0, ...noFocusRing }]}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="추가"
          disabled={!text.trim()}
          onPress={submit}
          style={{ width: 40, height: 40, borderRadius: 14, backgroundColor: text.trim() ? color.brand : color.sunken, alignItems: 'center', justifyContent: 'center' }}
        >
          <Icon name="plus" tint={text.trim() ? color.onDark : color.inkFaint} strokeWidth={2.4} size={20} />
        </Pressable>
      </View>

      {ideas.length ? (
        <View style={{ gap: space.sm }}>
          <Txt variant="label" tone="muted">
            냉장고에 없는 기본 재료
          </Txt>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {ideas.map((name) => (
              <Pressable
                key={name}
                accessibilityRole="button"
                accessibilityLabel={`${name} 추가`}
                onPress={() => onAdd(name)}
                style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 12, minHeight: 34, borderRadius: radius.pill, backgroundColor: pressed ? color.brandSoft : color.surface })}
              >
                <Txt>{FOODS.find((f) => f.name === name)?.emoji}</Txt>
                <Txt variant="label">{name}</Txt>
                <Icon name="plus" size={14} tint={color.brand} strokeWidth={2.2} />
              </Pressable>
            ))}
          </View>
        </View>
      ) : null}

      {done.length ? (
        <Pressable
          accessibilityRole="button"
          onPress={onStock}
          style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.base, borderRadius: radius.lg, backgroundColor: pressed ? '#1552B5' : color.brand })}
        >
          <Txt style={{ fontSize: 26, lineHeight: 32 }}>🧺</Txt>
          <View style={{ flex: 1 }}>
            <Txt variant="bodyStrong" tone="onDark">
              산 재료 {done.length}개 냉장고에 넣기
            </Txt>
            <Txt variant="caption" style={{ color: '#D6E4FB' }}>
              보관 위치와 유통기한을 자동으로 채워요
            </Txt>
          </View>
          <Icon name="chevronRight" size={18} tint={color.onDark} />
        </Pressable>
      ) : null}

      {todo.length === 0 && done.length === 0 ? (
        <Card style={{ alignItems: 'center', paddingVertical: space.xxl, gap: space.sm }}>
          <Txt style={{ fontSize: 44, lineHeight: 52 }}>🛒</Txt>
          <Txt variant="heading">장바구니가 비어 있어요</Txt>
          <Txt variant="caption" tone="muted" center>
            다 먹은 재료와 레시피에 부족한 재료가{'\n'}자동으로 여기에 담겨요
          </Txt>
        </Card>
      ) : null}

      {byCategory.map((g) => (
        <View key={g.value} style={{ gap: space.sm }}>
          <SectionHead title={g.label} count={g.list.length} />
          <View style={{ backgroundColor: color.surface, borderRadius: radius.lg, overflow: 'hidden' }}>
            {g.list.map((s, i) => (
              <ShopRow key={s.id} s={s} first={i === 0} onToggle={() => onToggle(s.id)} onRemove={() => onRemove(s)} />
            ))}
          </View>
        </View>
      ))}

      {done.length ? (
        <View style={{ gap: space.sm }}>
          <SectionHead title="장바구니에 담음" count={done.length} />
          <View style={{ backgroundColor: color.surface, borderRadius: radius.lg, overflow: 'hidden' }}>
            {done.map((s, i) => (
              <ShopRow key={s.id} s={s} first={i === 0} onToggle={() => onToggle(s.id)} onRemove={() => onRemove(s)} />
            ))}
          </View>
        </View>
      ) : null}

      <Card style={{ gap: space.md }}>
        <View style={{ gap: 2 }}>
          <Txt variant="heading">✨ AI 장보기 추천</Txt>
          <Txt variant="caption" tone="muted">
            지금 재고와 유통기한을 보고 이번 주에 살 것을 골라 드려요. 담기 전에는 아무것도 바뀌지 않아요.
          </Txt>
        </View>
        <WeekPlanSection items={items} shopping={shopping} onQueue={onQueueAi} />
      </Card>
    </>
  );
}

function ShopRow({ s, first, onToggle, onRemove }: { s: ShoppingItem; first: boolean; onToggle: () => void; onRemove: () => void }) {
  const tag = s.source === 'recipe' && s.note ? { label: `🍳 ${s.note}`, fg: '#0B5CAD', bg: color.brandSoft } : s.source ? SOURCE_TAG[s.source] : undefined;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', borderTopWidth: first ? 0 : 1, borderTopColor: color.hairline, paddingRight: space.base }}>
      <Pressable
        accessibilityRole="checkbox"
        accessibilityState={{ checked: s.done }}
        accessibilityLabel={s.name}
        onPress={onToggle}
        style={({ pressed }) => ({
          flex: 1,
          flexDirection: 'row',
          alignItems: 'center',
          gap: space.md,
          paddingLeft: space.base,
          paddingVertical: space.md,
          opacity: pressed ? 0.6 : 1,
        })}
      >
        <CheckMark on={s.done} />
        <Txt style={{ fontSize: 22, lineHeight: 28, opacity: s.done ? 0.4 : 1 }}>{emojiOf(s.name)}</Txt>
        <View style={{ flex: 1, gap: 3 }}>
          <Txt variant="bodyStrong" tone={s.done ? 'faint' : 'ink'} style={s.done ? { textDecorationLine: 'line-through' } : null}>
            {s.name}
          </Txt>
          {tag && !s.done ? <Tag label={tag.label} fg={tag.fg} bg={tag.bg} /> : null}
        </View>
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel={`${s.name} 지우기`} hitSlop={10} onPress={onRemove} style={{ padding: 6 }}>
        <Icon name="close" size={18} tint={color.inkFaint} />
      </Pressable>
    </View>
  );
}
