import { Pressable, View } from 'react-native';
import { Sheet } from '@/ui/Sheet';
import { Txt } from '@/ui/Text';
import { Icon } from '@/ui/Icon';
import { ActionTile, FoodTile, FRESH } from '@/ui/Kitchen';
import { ExpiryPicker, PlacePicker, QuantityPicker } from '@/ui/kitchen/Pickers';
import { describeLeft, formatDay, freshness, type PantryItem } from '@/domain/pantry';
import { emojiOf, sameFood } from '@/domain/foods';
import type { RecipeMatch } from '@/domain/recipes';
import { color, radius, space } from '@/theme/tokens';

/**
 * One item, opened. The three things people actually do with a fridge item are the three big
 * buttons; editing is below them and saves as it changes — there is no 저장 button to forget.
 */
export function ItemSheet({
  item,
  today,
  recipes,
  onClose,
  onChange,
  onConsume,
  onFinish,
  onDiscard,
  onRecipe,
}: {
  item: PantryItem | null;
  today: string;
  recipes: RecipeMatch[];
  onClose: () => void;
  onChange: (patch: Partial<PantryItem>) => void;
  onConsume: () => void;
  onFinish: () => void;
  onDiscard: () => void;
  onRecipe: (match: RecipeMatch) => void;
}) {
  const f = item ? freshness(item.expires, today) : 'none';
  const uses = item
    ? recipes.filter((m) => [...m.main, ...m.extra].some((s) => s.have && sameFood(s.have.name, item.name))).slice(0, 3)
    : [];

  return (
    <Sheet open={item !== null} onClose={onClose} title={item?.name ?? ''}>
      {item ? (
        <View style={{ gap: space.lg }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, backgroundColor: FRESH[f].bg, borderRadius: radius.lg, padding: space.base }}>
            <FoodTile emoji={emojiOf(item.name)} tone={f} size={56} />
            <View style={{ flex: 1, gap: 2 }}>
              <Txt variant="title" style={{ color: FRESH[f].fg }}>
                {describeLeft(item.expires, today)}
              </Txt>
              <Txt variant="caption" tone="muted">
                {item.expires ? `${formatDay(item.expires)}까지` : '기한을 추적하지 않아요'}
              </Txt>
            </View>
          </View>

          <View style={{ flexDirection: 'row', gap: space.sm }}>
            {item.quantity > 1 ? <ActionTile emoji="🍽️" label="하나 먹음" tone="primary" onPress={onConsume} /> : null}
            <ActionTile emoji="✅" label="다 먹음" tone={item.quantity > 1 ? 'default' : 'primary'} onPress={onFinish} />
            <ActionTile emoji="🗑️" label="버렸어요" tone="danger" onPress={onDiscard} />
          </View>

          {uses.length ? (
            <View style={{ gap: space.sm }}>
              <Txt variant="label" tone="muted">
                이 재료로 만들 수 있어요
              </Txt>
              {uses.map((m) => (
                <Pressable
                  key={m.recipe.id}
                  accessibilityRole="button"
                  onPress={() => onRecipe(m)}
                  style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md, borderRadius: radius.md, backgroundColor: pressed ? color.sunken : color.surface })}
                >
                  <Txt style={{ fontSize: 24, lineHeight: 30 }}>{m.recipe.emoji}</Txt>
                  <View style={{ flex: 1 }}>
                    <Txt variant="bodyStrong">{m.recipe.name}</Txt>
                    <Txt variant="caption" tone="muted">
                      {m.missing.length ? `${m.missing.join(', ')}만 있으면 돼요` : '지금 바로 만들 수 있어요'} · {m.recipe.minutes}분
                    </Txt>
                  </View>
                  <Icon name="chevronRight" size={18} tint={color.inkFaint} />
                </Pressable>
              ))}
            </View>
          ) : null}

          <QuantityPicker value={item.quantity} unit={item.unit} onChange={(quantity) => onChange({ quantity })} onUnit={(unit) => onChange({ unit })} />
          <ExpiryPicker value={item.expires} today={today} onChange={(expires) => onChange({ expires })} />
          <PlacePicker value={item.place} onChange={(place) => onChange({ place })} />
          <Txt variant="caption" tone="faint" center>
            바꾼 내용은 바로 저장돼요
          </Txt>
        </View>
      ) : null}
    </Sheet>
  );
}
