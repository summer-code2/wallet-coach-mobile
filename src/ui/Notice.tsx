import type { ReactNode } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { Icon, type IconName } from '@/ui/Icon';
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
  /*
    The tinted tones keep their edge and `quiet` does not, which is the same rule `Panel` and
    `ListGroup` follow: a tint one or two percent off the ground is not a reliable boundary on
    every display, but `sunken` against `canvas` is a step the eye already reads — and drawing a
    hairline around it as well made the quietest thing on the page the most outlined.
  */
  const skin = {
    quiet: { bg: color.sunken, border: 'transparent', width: 0 },
    alert: { bg: color.claySoft, border: color.clayEdge, width: 1 },
    pine: { bg: color.pineSoft, border: color.pineEdge, width: 1 },
    amber: { bg: color.amberSoft, border: color.amberEdge, width: 1 },
  }[tone];

  return (
    <View
      accessibilityRole={tone === 'alert' ? 'alert' : undefined}
      style={{
        backgroundColor: skin.bg,
        borderColor: skin.border,
        borderWidth: skin.width,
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

/**
 * Nothing here yet, and what to do about it.
 *
 * This existed and nothing used it, while 홈 and 기록 each drew their own — one with a 96pt
 * pine-tinted disc and a `title`, the other with an 80pt grey one and a `heading`, both a
 * sincere attempt at the same component on two different days. Two empty states that do not
 * match is the clearest signal a user gets that nobody is minding the whole app.
 *
 * `tone` is the one thing they were right to differ on. An empty state that is an *invitation*
 * — upload your first statement — is tinted and leads; one that is merely a *fact* — you have
 * not finished a coaching session yet — is grey and waits.
 */
export function Empty({
  icon,
  tone = 'quiet',
  title,
  detail,
  action,
}: {
  icon: IconName;
  tone?: 'quiet' | 'invite';
  title: string;
  detail?: string;
  action?: ReactNode;
}) {
  const invite = tone === 'invite';

  return (
    <View style={{ alignItems: 'center', gap: space.base, paddingVertical: space.section }}>
      <View
        style={{
          width: 88,
          height: 88,
          borderRadius: radius.xxl,
          backgroundColor: invite ? color.pineSoft : color.sunken,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Icon name={icon} size={36} tint={invite ? color.pine : color.inkFaint} strokeWidth={1.5} />
      </View>

      <View style={{ alignItems: 'center', gap: space.sm }}>
        <Txt variant="title" center>
          {title}
        </Txt>
        {detail ? (
          <Txt variant="read" tone="muted" center style={{ maxWidth: 280 }}>
            {detail}
          </Txt>
        ) : null}
      </View>

      {action ? <View style={{ marginTop: space.xs }}>{action}</View> : null}
    </View>
  );
}
