import type { ReactNode } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { Txt } from '@/ui/Text';
import { color, radius, space } from '@/theme/tokens';

/**
 * The four states every screen has to have an answer for, as components rather than as prose
 * each screen reinvents: something is loading, something went wrong, there is nothing here yet,
 * and something worth knowing before you trust the numbers.
 */

export function Notice({
  tone = 'quiet',
  title,
  detail,
  glyph,
  action,
}: {
  tone?: 'quiet' | 'alert' | 'pine' | 'amber';
  title: string;
  detail?: string;
  glyph?: string;
  action?: ReactNode;
}) {
  const skin = {
    quiet: { bg: color.sunken, border: color.hairline },
    alert: { bg: color.claySoft, border: color.clayEdge },
    pine: { bg: color.pineSoft, border: color.pineEdge },
    amber: { bg: color.amberSoft, border: color.amberEdge },
  }[tone];

  return (
    <View
      accessibilityRole={tone === 'alert' ? 'alert' : undefined}
      style={{
        backgroundColor: skin.bg,
        borderColor: skin.border,
        borderWidth: 1,
        borderRadius: radius.md,
        paddingHorizontal: space.base,
        paddingVertical: space.md,
        gap: space.sm,
      }}
    >
      <Txt variant="bodyStrong" tone={tone === 'alert' ? 'clay' : 'ink'}>
        {glyph ? `${glyph} ${title}` : title}
      </Txt>
      {detail ? (
        <Txt variant="caption" tone="muted">
          {detail}
        </Txt>
      ) : null}
      {action}
    </View>
  );
}

/** One line of "you should know this before trusting the figure above". */
export function Caveat({ label, detail }: { label: string; detail: string }) {
  return (
    <View style={{ flexDirection: 'row', gap: space.sm }}>
      <View
        style={{
          width: 3,
          borderRadius: radius.pill,
          backgroundColor: color.clayEdge,
          marginTop: 3,
          marginBottom: 3,
        }}
      />
      <View style={{ flex: 1, gap: 2 }}>
        <Txt variant="bodyStrong">{label}</Txt>
        <Txt variant="caption" tone="muted">
          {detail}
        </Txt>
      </View>
    </View>
  );
}

/** Work in progress, with what is being waited on named. Never a bare spinner. */
export function Waiting({ message }: { message: string }) {
  return (
    <View style={{ alignItems: 'center', gap: space.md, paddingVertical: space.section }}>
      <ActivityIndicator color={color.pine} />
      <Txt variant="body" tone="muted" center accessibilityLiveRegion="polite">
        {message}
      </Txt>
    </View>
  );
}

/** Nothing here yet, and what to do about it. */
export function Empty({ title, detail, action }: { title: string; detail?: string; action?: ReactNode }) {
  return (
    <View style={{ alignItems: 'center', gap: space.sm, paddingVertical: space.xxl, paddingHorizontal: space.base }}>
      <Txt variant="title" center>
        {title}
      </Txt>
      {detail ? (
        <Txt variant="body" tone="muted" center>
          {detail}
        </Txt>
      ) : null}
      {action ? <View style={{ marginTop: space.sm }}>{action}</View> : null}
    </View>
  );
}
