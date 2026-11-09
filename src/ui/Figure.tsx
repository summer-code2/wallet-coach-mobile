import { View } from 'react-native';
import { Num, Txt } from '@/ui/Text';
import { color, radius, space } from '@/theme/tokens';

/**
 * One number and what it means.
 *
 * Label above, value below, qualifier under that — in that order, because the label is what
 * makes the number readable and a phone user scans top-down, not left-right. The web build put
 * four of these in a row across a wide screen; here they stack in pairs, and the lead figure
 * gets its own full-width block so the first thing seen is the total, not four equal tiles.
 */
export function Figure({
  label,
  value,
  hint,
  tone = 'ink',
  lead = false,
}: {
  label: string;
  value: string;
  hint?: string;
  tone?: 'ink' | 'pine' | 'clay';
  lead?: boolean;
}) {
  return (
    <View style={{ gap: space.hair, flex: lead ? undefined : 1, minWidth: lead ? undefined : 132 }}>
      <Txt variant="micro" tone="faint">
        {label.toUpperCase()}
      </Txt>
      <Num variant={lead ? 'figure' : 'figureSm'} tone={tone} numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </Num>
      {hint ? (
        <Num variant="caption" tone="muted">
          {hint}
        </Num>
      ) : null}
    </View>
  );
}

/** Two or three figures sharing a row, wrapping instead of shrinking past readability. */
export function FigureRow({ children }: { children: React.ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.base, rowGap: space.lg }}>{children}</View>
  );
}

/** A label/value pair on one line — the calculation rows in the report. */
export function LedgerRow({
  label,
  value,
  strong,
  tone = 'ink',
  rule,
}: {
  label: string;
  value: string;
  strong?: boolean;
  tone?: 'ink' | 'pine' | 'clay' | 'muted';
  /** A hairline above, marking this row as a subtotal. */
  rule?: boolean;
}) {
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'baseline',
        justifyContent: 'space-between',
        gap: space.md,
        paddingTop: rule ? space.sm : 0,
        borderTopWidth: rule ? 1 : 0,
        borderTopColor: color.hairline,
      }}
    >
      <Txt variant={strong ? 'bodyStrong' : 'body'} tone={strong ? 'ink' : 'muted'} style={{ flexShrink: 1 }}>
        {label}
      </Txt>
      <Num variant={strong ? 'bodyStrong' : 'body'} tone={tone}>
        {value}
      </Num>
    </View>
  );
}

/** A small status word beside a heading. Carries a glyph so it never depends on colour. */
export function Tag({
  text,
  tone = 'neutral',
  glyph,
}: {
  text: string;
  tone?: 'neutral' | 'pine' | 'clay';
  glyph?: string;
}) {
  const skin = {
    neutral: { bg: color.sunken, border: color.hairline, fg: 'muted' as const },
    pine: { bg: color.pineSoft, border: color.pineEdge, fg: 'pine' as const },
    clay: { bg: color.claySoft, border: color.clayEdge, fg: 'clay' as const },
  }[tone];

  return (
    <View
      style={{
        paddingHorizontal: space.sm,
        paddingVertical: 3,
        borderRadius: radius.pill,
        borderWidth: 1,
        backgroundColor: skin.bg,
        borderColor: skin.border,
      }}
    >
      <Txt variant="micro" tone={skin.fg}>
        {glyph ? `${glyph} ${text}` : text}
      </Txt>
    </View>
  );
}

/** The two lists side by side, each marked with a glyph so the distinction is not colour. */
export function Pair({ yes, no }: { yes: string; no: string }) {
  return (
    <View style={{ gap: space.sm }}>
      {[
        { glyph: '보냄', text: yes, tone: 'pine' as const, bg: color.pineSoft },
        { glyph: '안 보냄', text: no, tone: 'clay' as const, bg: color.claySoft },
      ].map((row) => (
        <View key={row.glyph} style={{ flexDirection: 'row', gap: space.sm, alignItems: 'flex-start' }}>
          <View style={{ backgroundColor: row.bg, borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2 }}>
            <Txt variant="micro" tone={row.tone}>
              {row.glyph}
            </Txt>
          </View>
          <Txt variant="caption" style={{ flex: 1 }}>
            {row.text}
          </Txt>
        </View>
      ))}
    </View>
  );
}
