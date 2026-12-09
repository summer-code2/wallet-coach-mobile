import { useEffect, useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Sheet } from '@/ui/Sheet';
import { Field } from '@/ui/Field';
import { Button } from '@/ui/Button';
import { Icon } from '@/ui/Icon';
import { Txt } from '@/ui/Text';
import { Card, FoodTile } from '@/ui/Kitchen';
import { ExpiryPicker, PlacePicker, QuantityPicker } from '@/ui/kitchen/Pickers';
import { emojiOf, FOODS, itemFromName, lookupFood, QUICK_PICKS, suggestFoods, type NewItem } from '@/domain/foods';
import { todayISO } from '@/domain/pantry';
import { color, radius, space } from '@/theme/tokens';

/**
 * 재료 넣기 — the fastest path from a shopping bag to a tracked fridge.
 *
 * Three ways in, in the order people reach for them:
 *  1. Tap the tiles of what you bought (multi-select), then one button. Every field is filled from
 *     the dictionary — this is the path that needs no typing at all.
 *  2. Type a name; a known one fills its own defaults, an unknown one opens the detail form.
 *  3. 영수증 찍기, for a full shop.
 *
 * Dates are never typed. A preset or a ± stepper sets them, starting from the food's usual
 * shelf life, because "2026-11-28" on a phone keyboard is the step people skipped.
 */
export function AddItemSheet({
  open,
  onClose,
  onAdd,
  onReceipt,
}: {
  open: boolean;
  onClose: () => void;
  onAdd: (items: NewItem[]) => void;
  onReceipt: () => void;
}) {
  const today = todayISO();
  const [query, setQuery] = useState('');
  const [picked, setPicked] = useState<string[]>([]);
  const [form, setForm] = useState<NewItem | null>(null);

  useEffect(() => {
    if (!open) {
      setQuery('');
      setPicked([]);
      setForm(null);
    }
  }, [open]);

  const suggestions = useMemo(() => suggestFoods(query, 8), [query]);
  const exact = query.trim() ? lookupFood(query) : null;

  const toggle = (name: string) =>
    setPicked((list) => (list.includes(name) ? list.filter((n) => n !== name) : [...list, name]));

  const openForm = (name: string) => setForm(itemFromName(name, today));

  const addPicked = () => {
    onAdd(picked.map((name) => itemFromName(name, today)));
    onClose();
  };

  if (form) {
    return (
      <Sheet open={open} onClose={onClose} title="재료 정보" subtitle="자주 쓰는 값으로 채워 뒀어요. 포장지와 다르면 바꿔 주세요.">
        <View style={{ gap: space.lg }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
            <FoodTile emoji={emojiOf(form.name)} size={56} />
            <View style={{ flex: 1 }}>
              <Field value={form.name} onChangeText={(name) => setForm({ ...form, name })} placeholder="재료 이름" />
            </View>
          </View>
          <QuantityPicker value={form.quantity} unit={form.unit} onChange={(quantity) => setForm({ ...form, quantity })} onUnit={(unit) => setForm({ ...form, unit })} />
          <PlacePicker value={form.place} onChange={(place) => setForm({ ...form, place })} />
          <ExpiryPicker value={form.expires} today={today} onChange={(expires) => setForm({ ...form, expires })} />
          <View style={{ gap: space.sm }}>
            <Button
              label="냉장고에 넣기"
              disabled={!form.name.trim()}
              onPress={() => {
                onAdd([{ ...form, name: form.name.trim() }]);
                onClose();
              }}
              full
            />
            <Button label="뒤로" kind="ghost" onPress={() => setForm(null)} full />
          </View>
        </View>
      </Sheet>
    );
  }

  return (
    <Sheet open={open} onClose={onClose} title="무엇을 샀나요?" subtitle="눌러서 고르면 유통기한까지 알아서 채워 드려요.">
      <View style={{ gap: space.lg }}>
        <Field
          value={query}
          onChangeText={setQuery}
          placeholder="재료 검색 · 예: 두부, 삼겹살"
          onSubmit={() => query.trim() && openForm(exact?.name ?? query.trim())}
        />

        {query.trim() ? (
          <View style={{ gap: space.sm }}>
            {suggestions.map((food) => (
              <Pressable
                key={food.name}
                accessibilityRole="button"
                onPress={() => openForm(food.name)}
                style={({ pressed }) => ({
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: space.md,
                  padding: space.md,
                  borderRadius: radius.md,
                  backgroundColor: pressed ? color.sunken : color.surface,
                })}
              >
                <FoodTile emoji={food.emoji} size={40} />
                <View style={{ flex: 1 }}>
                  <Txt variant="bodyStrong">{food.name}</Txt>
                  <Txt variant="caption" tone="muted">
                    {food.shelfDays ? `보통 ${food.shelfDays}일 보관` : '기한 걱정 없는 재료'}
                  </Txt>
                </View>
                <Icon name="chevronRight" size={18} tint={color.inkFaint} />
              </Pressable>
            ))}
            {!exact ? (
              <Button label={`'${query.trim()}' 직접 추가하기`} kind="secondary" onPress={() => openForm(query.trim())} full />
            ) : null}
          </View>
        ) : (
          <>
            <Card onPress={onReceipt} style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, backgroundColor: color.brandSoft }}>
              <View style={{ width: 44, height: 44, borderRadius: 14, backgroundColor: color.brand, alignItems: 'center', justifyContent: 'center' }}>
                <Icon name="camera" tint={color.onDark} />
              </View>
              <View style={{ flex: 1 }}>
                <Txt variant="bodyStrong">영수증 찍고 한 번에 넣기</Txt>
                <Txt variant="caption" tone="muted">
                  AI가 품목과 예상 기한을 읽어요
                </Txt>
              </View>
              <Icon name="chevronRight" size={18} tint={color.brand} />
            </Card>

            <View style={{ gap: space.sm }}>
              <Txt variant="label" tone="muted">
                자주 사는 재료
              </Txt>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
                {QUICK_PICKS.map((name) => {
                  const food = FOODS.find((f) => f.name === name)!;
                  const on = picked.includes(name);
                  return (
                    <Pressable
                      key={name}
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: on }}
                      accessibilityLabel={name}
                      onPress={() => toggle(name)}
                      style={({ pressed }) => ({
                        width: '23%',
                        flexGrow: 1,
                        aspectRatio: 1,
                        maxHeight: 92,
                        borderRadius: radius.lg,
                        backgroundColor: on ? color.brandSoft : color.surface,
                        borderWidth: 2,
                        borderColor: on ? color.brand : 'transparent',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: 2,
                        transform: [{ scale: pressed ? 0.95 : 1 }],
                      })}
                    >
                      <Txt style={{ fontSize: 26, lineHeight: 32 }}>{food.emoji}</Txt>
                      <Txt variant="label" tone={on ? 'brand' : 'ink'}>
                        {name}
                      </Txt>
                      {on ? (
                        <View style={{ position: 'absolute', top: 6, right: 6, width: 18, height: 18, borderRadius: 9, backgroundColor: color.brand, alignItems: 'center', justifyContent: 'center' }}>
                          <Icon name="check" size={12} tint={color.onDark} strokeWidth={3} />
                        </View>
                      ) : null}
                    </Pressable>
                  );
                })}
              </View>
            </View>

            <Button
              label={picked.length ? `${picked.length}개 바로 넣기` : '재료를 골라 주세요'}
              disabled={!picked.length}
              onPress={addPicked}
              full
            />
          </>
        )}
      </View>
    </Sheet>
  );
}
