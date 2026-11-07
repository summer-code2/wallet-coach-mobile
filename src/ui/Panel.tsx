import type { ReactNode } from 'react';
import { View, type ViewStyle } from 'react-native';
import { Txt } from '@/ui/Text';
import { color, radius, space } from '@/theme/tokens';

/**
 * A group of related content on the page.
 *
 * Not a "card": it has a hairline and no shadow, and adjacent panels are separated by the page
 * gap rather than by elevation. The web build reached for a drop-shadowed card for every single
 * block, which flattened the hierarchy — if everything floats, nothing is above anything else.
 */
export function Panel({
  title,
  trailing,
  footnote,
  tone = 'surface',
  padded = true,
  children,
  style,
}: {
  title?: string;
  /** A badge or action aligned with the title. */
  trailing?: ReactNode;
  /** Small print that qualifies what is above it — where the figures came from, what they omit. */
  footnote?: string;
  tone?: 'surface' | 'quiet' | 'alert' | 'pine';
  padded?: boolean;
  children?: ReactNode;
  style?: ViewStyle;
}) {
  const skin: Record<string, ViewStyle> = {
    surface: { backgroundColor: color.surface, borderColor: color.hairline },
    quiet: { backgroundColor: color.sunken, borderColor: color.hairline },
    alert: { backgroundColor: color.claySoft, borderColor: color.clayEdge },
    pine: { backgroundColor: color.pineSoft, borderColor: color.pineEdge },
  };

  return (
    <View
      style={[
        { borderRadius: radius.lg, borderWidth: 1, overflow: 'hidden' },
        skin[tone],
        padded && { paddingHorizontal: space.base, paddingVertical: space.base },
        style,
      ]}
    >
      {title ? (
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: space.sm,
            marginBottom: space.md,
            paddingHorizontal: padded ? 0 : space.base,
            paddingTop: padded ? 0 : space.base,
          }}
        >
          <Txt variant="heading" style={{ flexShrink: 1 }}>
            {title}
          </Txt>
          {trailing}
        </View>
      ) : null}

      {children}

      {footnote ? (
        <Txt
          variant="caption"
          tone="faint"
          style={{ marginTop: space.md, paddingHorizontal: padded ? 0 : space.base, paddingBottom: padded ? 0 : space.base }}
        >
          {footnote}
        </Txt>
      ) : null}
    </View>
  );
}

/** A hairline between rows inside a panel. Full-bleed when the panel is unpadded. */
export function Divider({ inset = 0 }: { inset?: number }) {
  return <View style={{ height: 1, backgroundColor: color.hairline, marginLeft: inset }} />;
}
