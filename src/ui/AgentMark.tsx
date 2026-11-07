import { View } from 'react-native';
import { Txt } from '@/ui/Text';
import { ROLE_BLURB, type Role } from '@/domain/agents/types';
import { color, radius, space } from '@/theme/tokens';

/**
 * How a consultation role is presented.
 *
 * The user is not required to know there are four agents, or what a "blackboard" is. What they
 * need is to be able to tell one speaker from another and to know, in one short phrase, why this
 * one is talking — so each role carries a plain-language job description the first time it
 * appears, and colour is never the only thing distinguishing it: the avatar carries the role's
 * initial and the name is always printed.
 */

const INITIAL: Record<Role, string> = { 분석가: '분', 전략가: '전', 검토관: '검', 코치: '코' };

/** What the role does, in words that do not mention agents. */
export const ROLE_JOB: Record<Role, string> = {
  분석가: '내역에서 눈에 띄는 점을 찾아 물어봐요',
  전략가: '바꿀 행동 하나를 숫자로 제안해요',
  검토관: '그 제안이 내역과 맞는지 따져봐요',
  코치: '최종 계획과 리포트를 정리해요',
};

export function AgentAvatar({ role, size = 34 }: { role: Role; size?: number }) {
  const skin = color.role[role];
  return (
    <View
      accessible={false}
      style={{
        width: size,
        height: size,
        borderRadius: radius.pill,
        backgroundColor: skin.bg,
        borderWidth: 1,
        borderColor: skin.fg + '33',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Txt variant="label" style={{ color: skin.fg }}>
        {INITIAL[role]}
      </Txt>
    </View>
  );
}

export function AgentName({ role, job }: { role: Role; job?: boolean }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'baseline', flexWrap: 'wrap', gap: space.sm, flexShrink: 1 }}>
      <Txt variant="label" style={{ color: color.role[role].fg }}>
        {role}
      </Txt>
      {job ? (
        <Txt variant="caption" tone="faint" style={{ flexShrink: 1 }}>
          {ROLE_JOB[role]}
        </Txt>
      ) : null}
    </View>
  );
}

/** The role's own one-liner from the domain, used where the team is introduced. */
export const roleBlurb = (role: Role) => ROLE_BLURB[role];
