import { View } from 'react-native';
import { Sheet } from '@/ui/Sheet';
import { Txt } from '@/ui/Text';
import { Button } from '@/ui/Button';
import { Icon } from '@/ui/Icon';
import { DBadge, Tag } from '@/ui/Kitchen';
import { freshness } from '@/domain/pantry';
import { josa } from '@/domain/foods';
import type { IngredientState, RecipeMatch } from '@/domain/recipes';
import { color, radius, space } from '@/theme/tokens';

function IngredientRow({ s, today, optional }: { s: IngredientState; today: string; optional?: boolean }) {
  const have = Boolean(s.have);
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: 10 }}>
      <View
        style={{
          width: 24,
          height: 24,
          borderRadius: 12,
          backgroundColor: have ? '#E2F5EC' : color.sunken,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        {have ? <Icon name="check" size={14} tint="#0B7A55" strokeWidth={2.6} /> : <Icon name="plus" size={13} tint={color.inkFaint} strokeWidth={2.2} />}
      </View>
      <Txt variant="body" tone={have ? 'ink' : 'muted'} style={{ flex: 1 }}>
        {s.name}
        {optional ? <Txt variant="caption" tone="faint">  (있으면 좋아요)</Txt> : null}
      </Txt>
      {s.have ? (
        <DBadge expires={s.have.expires} today={today} tone={freshness(s.have.expires, today)} />
      ) : (
        <Txt variant="label" tone="faint">
          없음
        </Txt>
      )}
    </View>
  );
}

/**
 * A recipe against this fridge: what is on hand (with its D-day), what is missing, and two
 * actions — put the missing things on the list, or mark it cooked and use up what it took.
 */
export function RecipeSheet({
  match,
  today,
  onClose,
  onShop,
  onCook,
}: {
  match: RecipeMatch | null;
  today: string;
  onClose: () => void;
  onShop: (names: string[]) => void;
  onCook: () => void;
}) {
  if (!match) return <Sheet open={false} onClose={onClose} title="">{null}</Sheet>;
  const { recipe } = match;
  const extrasOwned = match.extra.filter((e) => e.have);
  const extrasMissing = match.extra.filter((e) => !e.have);

  return (
    <Sheet open onClose={onClose} title={`${recipe.emoji} ${recipe.name}`} subtitle={`${recipe.minutes}분 · 기본 레시피`}>
      <View style={{ gap: space.lg }}>
        {match.rescues.length ? (
          <View style={{ backgroundColor: '#FFF1DC', borderRadius: radius.md, padding: space.md, flexDirection: 'row', gap: space.sm, alignItems: 'center' }}>
            <Txt>🛟</Txt>
            <Txt variant="callout" style={{ flex: 1, color: '#7A4300' }}>
              곧 상하는 <Txt variant="bodyStrong" style={{ color: '#7A4300' }}>{match.rescues.map((r) => r.name).join(', ')}</Txt>
              {josa(match.rescues[match.rescues.length - 1].name, '을', '를')} 구할 수 있어요
            </Txt>
          </View>
        ) : null}

        <View style={{ backgroundColor: color.surface, borderRadius: radius.lg, paddingHorizontal: space.base, paddingVertical: space.sm }}>
          <Txt variant="label" tone="muted" style={{ paddingTop: space.sm }}>
            재료
          </Txt>
          {match.main.map((s) => (
            <IngredientRow key={s.name} s={s} today={today} />
          ))}
          {extrasOwned.map((s) => (
            <IngredientRow key={s.name} s={s} today={today} optional />
          ))}
          {extrasMissing.length ? (
            <Txt variant="caption" tone="faint" style={{ paddingBottom: space.sm }}>
              더 넣어도 좋아요: {extrasMissing.map((e) => e.name).join(', ')}
            </Txt>
          ) : null}
          {recipe.seasoning.length ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, paddingVertical: space.sm, borderTopWidth: 1, borderTopColor: color.hairline }}>
              <Txt variant="caption" tone="muted">
                기본 양념
              </Txt>
              {recipe.seasoning.map((s) => (
                <Tag key={s} label={s} />
              ))}
            </View>
          ) : null}
        </View>

        <View style={{ gap: space.md }}>
          <Txt variant="label" tone="muted">
            만드는 법
          </Txt>
          {recipe.steps.map((step, i) => (
            <View key={step} style={{ flexDirection: 'row', gap: space.md }}>
              <View style={{ width: 26, height: 26, borderRadius: 13, backgroundColor: color.ink, alignItems: 'center', justifyContent: 'center' }}>
                <Txt variant="label" tone="onDark">
                  {i + 1}
                </Txt>
              </View>
              <Txt variant="read" style={{ flex: 1 }}>
                {step}
              </Txt>
            </View>
          ))}
        </View>

        <View style={{ gap: space.sm }}>
          {match.missing.length ? (
            <Button label={`없는 재료 ${match.missing.length}개 장바구니에 담기`} kind="secondary" onPress={() => onShop(match.missing)} full />
          ) : null}
          <Button label="다 만들었어요 · 쓴 재료 빼기" onPress={onCook} full />
          <Txt variant="caption" tone="faint" center>
            쓴 재료는 하나씩 줄고, 다 떨어진 재료는 장바구니에 담겨요
          </Txt>
        </View>
      </View>
    </Sheet>
  );
}
