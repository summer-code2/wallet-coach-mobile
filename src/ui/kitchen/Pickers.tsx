import { Pressable, ScrollView, View } from 'react-native';
import { Txt } from '@/ui/Text';
import { Stepper } from '@/ui/Kitchen';
import { addDays } from '@/domain/pantry-ai';
import { describeLeft, EXPIRY_PRESETS, formatDay, PLACES, type Place } from '@/domain/pantry';
import { color, radius, space } from '@/theme/tokens';

const UNITS = ['개', '팩', '봉', '모', '단', '구', 'g', 'kg'];
const PLACE_EMOJI: Record<Place, string> = { fridge: '❄️', freezer: '🧊', pantry: '🏠' };

function Pill({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: on }}
      onPress={onPress}
      style={({ pressed }) => ({
        paddingHorizontal: 14,
        minHeight: 38,
        justifyContent: 'center',
        borderRadius: radius.pill,
        backgroundColor: on ? color.ink : color.surface,
        opacity: pressed ? 0.8 : 1,
      })}
    >
      <Txt variant="label" tone={on ? 'onDark' : 'ink'}>
        {label}
      </Txt>
    </Pressable>
  );
}

export function QuantityPicker({
  value,
  unit,
  onChange,
  onUnit,
}: {
  value: number;
  unit: string;
  onChange: (next: number) => void;
  onUnit: (next: string) => void;
}) {
  const units = UNITS.includes(unit) ? UNITS : [unit, ...UNITS];
  return (
    <View style={{ gap: space.sm }}>
      <Txt variant="label" tone="muted">
        수량
      </Txt>
      <Stepper
        value={`${value}${unit}`}
        minusDisabled={value <= 1}
        onMinus={() => onChange(Math.max(1, value - 1))}
        onPlus={() => onChange(value + 1)}
      />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
        {units.map((u) => (
          <Pill key={u} label={u} on={u === unit} onPress={() => onUnit(u)} />
        ))}
      </ScrollView>
    </View>
  );
}

export function PlacePicker({ value, onChange }: { value: Place; onChange: (next: Place) => void }) {
  return (
    <View style={{ gap: space.sm }}>
      <Txt variant="label" tone="muted">
        보관 위치
      </Txt>
      <View style={{ flexDirection: 'row', gap: space.sm }}>
        {PLACES.map((p) => {
          const on = p.value === value;
          return (
            <Pressable
              key={p.value}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              onPress={() => onChange(p.value)}
              style={{
                flex: 1,
                minHeight: 52,
                borderRadius: radius.md,
                borderWidth: 2,
                borderColor: on ? color.brand : 'transparent',
                backgroundColor: on ? color.brandSoft : color.surface,
                alignItems: 'center',
                justifyContent: 'center',
                flexDirection: 'row',
                gap: 6,
              }}
            >
              <Txt>{PLACE_EMOJI[p.value]}</Txt>
              <Txt variant="bodyStrong" tone={on ? 'brand' : 'ink'}>
                {p.label}
              </Txt>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

/** Presets for the common cases, a day stepper for the package that says otherwise. */
export function ExpiryPicker({
  value,
  today,
  onChange,
}: {
  value: string | null;
  today: string;
  onChange: (next: string | null) => void;
}) {
  const presetOn = (days: number | null) => (days === null ? value === null : value === addDays(today, days));
  return (
    <View style={{ gap: space.sm }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <Txt variant="label" tone="muted">
          유통기한
        </Txt>
        <Txt variant="label" tone="brand">
          {value ? describeLeft(value, today) : ''}
        </Txt>
      </View>
      <Stepper
        value={formatDay(value)}
        minusDisabled={value === null}
        onMinus={() => value && onChange(addDays(value, -1))}
        onPlus={() => onChange(addDays(value ?? today, 1))}
      />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        {EXPIRY_PRESETS.map((p) => (
          <Pill
            key={p.label}
            label={p.label}
            on={presetOn(p.days)}
            onPress={() => onChange(p.days === null ? null : addDays(today, p.days))}
          />
        ))}
      </View>
    </View>
  );
}
