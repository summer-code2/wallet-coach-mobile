import { useState } from 'react';
import { Platform, TextInput, View, type KeyboardTypeOptions, type TextStyle } from 'react-native';
import { Txt } from '@/ui/Text';
import { color, radius, space, type } from '@/theme/tokens';

/** The browser's own ring is `outline-style: auto`, which ignores a width of zero. Web only. */
export const noFocusRing = (Platform.OS === 'web' ? { outlineStyle: 'none' } : {}) as TextStyle;

/**
 * A text or number field.
 *
 * `fontSize` is 16 and never smaller: iOS zooms the viewport on a smaller field, and on a phone
 * the field is usually the last thing above the keyboard where there is no room to zoom back.
 * Money fields get `decimal-pad` rather than `numeric` so the Korean keyboard does not open on a
 * letters layout for a field that only takes digits.
 */
export function Field({
  label,
  hint,
  value,
  onChangeText,
  placeholder,
  suffix,
  keyboardType = 'default',
  multiline,
  maxLength,
  rows = 4,
  onSubmit,
  autoFocus,
}: {
  label?: string;
  hint?: string;
  value: string;
  onChangeText: (next: string) => void;
  placeholder?: string;
  /** A unit printed inside the field's right edge — 원, %, 회. */
  suffix?: string;
  keyboardType?: KeyboardTypeOptions;
  multiline?: boolean;
  maxLength?: number;
  rows?: number;
  onSubmit?: () => void;
  /** Opens the keyboard on arrival. Only for a screen whose whole purpose is this one field. */
  autoFocus?: boolean;
}) {
  /* The frame shows focus, so the browser's own black ring inside it can go. */
  const [focused, setFocused] = useState(false);
  return (
    <View style={{ gap: space.sm }}>
      {label ? <Txt variant="label">{label}</Txt> : null}
      {hint ? (
        <Txt variant="caption" tone="muted">
          {hint}
        </Txt>
      ) : null}

      <View
        style={{
          flexDirection: 'row',
          alignItems: multiline ? 'flex-start' : 'center',
          gap: space.sm,
          borderWidth: 1,
          borderColor: focused ? color.brand : color.hairlineStrong,
          borderRadius: radius.md,
          backgroundColor: color.surface,
          paddingHorizontal: space.md,
          paddingVertical: multiline ? space.md : space.sm,
        }}
      >
        <TextInput
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder}
          placeholderTextColor={color.inkFaint}
          keyboardType={keyboardType}
          multiline={multiline}
          maxLength={maxLength}
          accessibilityLabel={label}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onSubmitEditing={onSubmit}
          autoFocus={autoFocus}
          returnKeyType={onSubmit ? 'send' : 'default'}
          textAlignVertical={multiline ? 'top' : 'center'}
          style={[
            type.read,
            {
              flex: 1,
              color: color.ink,
              minHeight: multiline ? rows * 24 : 30,
              paddingVertical: 0,
              ...noFocusRing,
              ...(keyboardType === 'decimal-pad' || keyboardType === 'number-pad' ? type.nums : null),
            },
          ]}
        />
        {suffix ? (
          <Txt variant="body" tone="muted">
            {suffix}
          </Txt>
        ) : null}
      </View>
    </View>
  );
}
