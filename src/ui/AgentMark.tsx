import { View } from 'react-native';
import { Txt } from '@/ui/Text';
import { AgentFace } from '@/ui/AgentFace';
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

/** What the role does, in words that do not mention agents. */
export const ROLE_JOB: Record<Role, string> = {
  분석가: '내역에서 눈에 띄는 점을 찾아 물어봐요',
  전략가: '바꿀 행동 하나를 숫자로 제안해요',
  검토관: '그 제안이 내역과 맞는지 따져봐요',
  코치: '최종 계획과 리포트를 정리해요',
};

/**
 * How each one behaves, in two or three words.
 *
 * Shown beside the name where there is room. It is not flavour text: the reviewer is about to
 * reject something in front of the user, and a person who has been told that one is 깐깐 reads
 * the rejection as the team working rather than as the app changing its mind.
 */
export const ROLE_TRAIT: Record<Role, string> = {
  분석가: '꼼꼼하게 들여다봐요',
  전략가: '과감하게 제안해요',
  검토관: '깐깐하게 따져요',
  코치: '부드럽게 정리해요',
};

export function AgentAvatar({ role, size = 34 }: { role: Role; size?: number }) {
  return <AgentFace role={role} size={size} />;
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
