import type { ReactNode } from 'react';
import { View, type ViewStyle } from 'react-native';
import { Txt } from '@/ui/Text';
import { color, radius, space } from '@/theme/tokens';

/**
 * A group of related content on the page.
 *
 * Borderless, and that is the point. v2 drew a hairline around every panel on a near-white
 * canvas, so a screen with five groups had five outlines competing with its content. On the grey
 * ground a white rectangle already *is* a bounded object: the step in lightness does the work the
 * line was doing, which is why removing the line made the page quieter rather than vaguer.
 *
 * No shadow either. The web build reached for a drop-shadowed card for every block, which
 * flattens hierarchy — if everything floats, nothing is above anything else. Elevation in this
 * app is reserved for things that genuinely float over the page: the pinned action bar, a sheet.
 *
 * The tinted tones keep a border, because a tint one or two percent off the canvas is not a
 * reliable edge on every display — pineSoft against the grey ground is a 3% step.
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
    surface: { backgroundColor: color.surface, borderWidth: 0 },
    quiet: { backgroundColor: color.sunken, borderWidth: 0 },
    alert: { backgroundColor: color.claySoft, borderWidth: 1, borderColor: color.clayEdge },
    pine: { backgroundColor: color.pineSoft, borderWidth: 1, borderColor: color.pineEdge },
  };

  return (
    <View
      style={[
        { borderRadius: radius.lg, overflow: 'hidden' },
        skin[tone],
        padded && { paddingHorizontal: space.lg, paddingVertical: space.lg },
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
            paddingHorizontal: padded ? 0 : space.lg,
            paddingTop: padded ? 0 : space.lg,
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
          style={{ marginTop: space.md, paddingHorizontal: padded ? 0 : space.lg, paddingBottom: padded ? 0 : space.lg }}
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
