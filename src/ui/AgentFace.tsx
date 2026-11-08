import Svg, { Circle, Ellipse, Path, Rect } from 'react-native-svg';
import { View } from 'react-native';
import type { Role } from '@/domain/agents/types';
import { color, radius } from '@/theme/tokens';

/**
 * A face for each coach.
 *
 * The four roles were a coloured disc with an initial in it. That is a legend, not a cast — and
 * the consultation only works as a conversation if the four read as four different people with
 * four different jobs. "검토관" tells you nothing about why that one keeps sending plans back.
 *
 * So each face is drawn to its temperament, and the silhouettes are deliberately unlike one
 * another: a magnifier, a sprouted bulb, a hard squint, a soft smile. That difference is also
 * doing accessibility work. The role palette's worst adjacent pair sits at ΔE 6.2 under protan
 * simulation, which is legal only while colour is never the sole cue — the initials used to be
 * that second cue, and a distinct shape is a stronger one than a letter at 11pt. The name is
 * still printed beside every appearance, so there is a third.
 *
 * Drawn rather than illustrated: four PNGs would be four assets to ship, to scale and to
 * re-colour for a theme, and at 26px a photo-real avatar is mud. These are a dozen vector
 * primitives each and stay crisp at any size.
 */

type Props = { role: Role; size?: number };

/** Common geometry, in a 40×40 viewBox so every face lines up with the others. */
const BOX = 40;

export function AgentFace({ role, size = 36 }: Props) {
  const skin = color.role[role];

  return (
    <View
      accessible={false}
      style={{
        width: size,
        height: size,
        borderRadius: radius.pill,
        backgroundColor: skin.bg,
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden',
      }}
    >
      <Svg width={size} height={size} viewBox={`0 0 ${BOX} ${BOX}`}>
        {role === '분석가' ? <Analyst tint={skin.fg} /> : null}
        {role === '전략가' ? <Strategist tint={skin.fg} /> : null}
        {role === '검토관' ? <Reviewer tint={skin.fg} /> : null}
        {role === '코치' ? <Coach tint={skin.fg} /> : null}
      </Svg>
    </View>
  );
}

/**
 * 분석가 — curious, and looking closely at something.
 *
 * The magnifier covers one eye, which is the whole characterisation: this one is not addressing
 * you, it is reading your statement.
 */
function Analyst({ tint }: { tint: string }) {
  return (
    <>
      <Circle cx={20} cy={21} r={11.5} fill={tint} opacity={0.14} />
      {/* a tuft, so the head is not a plain disc */}
      <Path d="M20 8.5c0-2 1.6-3.2 3-2.6" stroke={tint} strokeWidth={1.8} strokeLinecap="round" fill="none" />
      <Circle cx={15.5} cy={20} r={1.7} fill={tint} />
      {/* the lens, over the other eye */}
      <Circle cx={25} cy={19.5} r={5.4} stroke={tint} strokeWidth={2} fill="none" />
      <Circle cx={25} cy={19.5} r={5.4} fill={tint} opacity={0.1} />
      <Path d="M29 23.6l3.4 3.4" stroke={tint} strokeWidth={2.2} strokeLinecap="round" />
      <Path d="M15 26.5c1.8 1.4 4 1.4 5.8 0" stroke={tint} strokeWidth={1.8} strokeLinecap="round" fill="none" />
    </>
  );
}

/**
 * 전략가 — the one with the idea, mid-thought.
 *
 * A bulb sprouting out of the head and a spark beside it. Eyes wide open rather than curved:
 * this one is excited, not reassuring.
 */
function Strategist({ tint }: { tint: string }) {
  return (
    <>
      <Circle cx={19} cy={23} r={11} fill={tint} opacity={0.14} />
      {/* bulb */}
      <Path
        d="M19 4.5c3.2 0 5.3 2.3 5.3 5.1 0 2-1.3 3-1.9 4.1h-6.8c-.6-1.1-1.9-2.1-1.9-4.1C13.7 6.8 15.8 4.5 19 4.5z"
        fill={tint}
        opacity={0.22}
        stroke={tint}
        strokeWidth={1.7}
        strokeLinejoin="round"
      />
      <Rect x={16.2} y={14.6} width={5.6} height={1.9} rx={0.95} fill={tint} />
      {/* spark */}
      <Path d="M30.5 8.2l.9 2.3 2.3.9-2.3.9-.9 2.3-.9-2.3-2.3-.9 2.3-.9z" fill={tint} />
      <Circle cx={15.6} cy={23.4} r={1.8} fill={tint} />
      <Circle cx={22.4} cy={23.4} r={1.8} fill={tint} />
      <Path d="M16.2 28.4c1.7 1.6 4.2 1.6 5.9 0" stroke={tint} strokeWidth={1.8} strokeLinecap="round" fill="none" />
    </>
  );
}

/**
 * 검토관 — sharp, and unimpressed.
 *
 * Angled brows and a flat mouth pulled to one side. The stamp at the shoulder is the job: this
 * is the only role that can send a proposal back, and it reads as a stamp rather than a cross
 * because a rejection here is a verdict on the numbers, not a scolding.
 */
function Reviewer({ tint }: { tint: string }) {
  return (
    <>
      <Circle cx={19} cy={20} r={11.5} fill={tint} opacity={0.14} />
      {/* brows, hard angles */}
      <Path d="M11.6 15.6l5.2 2.1" stroke={tint} strokeWidth={2.1} strokeLinecap="round" />
      <Path d="M26.4 15.6l-5.2 2.1" stroke={tint} strokeWidth={2.1} strokeLinecap="round" />
      {/* one eye narrowed to a line — the squint is the whole character */}
      <Path d="M13.4 21.4h3.4" stroke={tint} strokeWidth={2.1} strokeLinecap="round" />
      <Circle cx={23.2} cy={21.2} r={1.9} fill={tint} />
      <Path d="M15.6 26.8c2.2-.9 4.4-.9 6 .4" stroke={tint} strokeWidth={1.8} strokeLinecap="round" fill="none" />
      {/* the stamp */}
      <Rect x={26} y={25} width={10} height={9} rx={2.4} fill={tint} opacity={0.2} />
      <Rect x={26} y={25} width={10} height={9} rx={2.4} stroke={tint} strokeWidth={1.6} fill="none" />
      <Path d="M28.6 29.6l1.9 2 3-3.4" stroke={tint} strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" fill="none" />
    </>
  );
}

/**
 * 코치 — warm, and the one who closes.
 *
 * The only face with closed, curved eyes and a full smile. It carries a small heart rather than
 * a clipboard: by the time this one speaks the arguing is over and the job is to hand the
 * person something they will actually do.
 */
function Coach({ tint }: { tint: string }) {
  return (
    <>
      <Circle cx={20} cy={21} r={11.5} fill={tint} opacity={0.14} />
      <Ellipse cx={20} cy={9.6} rx={3.4} ry={2.3} fill={tint} opacity={0.3} />
      {/* eyes closed, smiling */}
      <Path d="M13.6 19.8c1.1-1.5 2.9-1.5 4 0" stroke={tint} strokeWidth={1.9} strokeLinecap="round" fill="none" />
      <Path d="M22.4 19.8c1.1-1.5 2.9-1.5 4 0" stroke={tint} strokeWidth={1.9} strokeLinecap="round" fill="none" />
      <Path d="M15 24.6c2.4 2.8 7.6 2.8 10 0" stroke={tint} strokeWidth={1.9} strokeLinecap="round" fill="none" />
      {/* cheeks */}
      <Circle cx={12.6} cy={24} r={1.5} fill={tint} opacity={0.3} />
      <Circle cx={27.4} cy={24} r={1.5} fill={tint} opacity={0.3} />
      {/* heart */}
      <Path
        d="M31.6 8.2c.9-1 2.4-.5 2.4.9 0 1.4-2.4 3.1-2.4 3.1s-2.4-1.7-2.4-3.1c0-1.4 1.5-1.9 2.4-.9z"
        fill={tint}
      />
    </>
  );
}
