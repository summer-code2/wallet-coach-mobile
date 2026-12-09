import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { color } from '@/theme/tokens';

/**
 * The app's icon set, drawn here rather than installed.
 *
 * A vector-icon package would bring five thousand glyphs in six families to use a dozen, and the
 * families do not agree with each other on stroke weight or corner radius — which is exactly the
 * inconsistency the redesign is trying to remove. These are drawn on one 24-unit grid with one
 * stroke weight, so a row of them reads as one set.
 *
 * Stroke, not fill: a 1.7px outline at 24pt matches the weight of 17pt semibold text beside it,
 * where a filled glyph would out-shout its own label.
 */

export type IconName =
  | 'home'
  | 'history'
  | 'person'
  | 'plus'
  | 'camera'
  | 'file'
  | 'card'
  | 'chart'
  | 'target'
  | 'chat'
  | 'check'
  | 'alert'
  | 'lock'
  | 'chevronRight'
  | 'chevronLeft'
  | 'chevronDown'
  | 'close'
  | 'trash'
  | 'edit'
  | 'sparkle'
  | 'arrowUp'
  | 'arrowDown'
  | 'fridge';

const PATHS: Record<IconName, { d?: string[]; extra?: 'card' | 'dot' }> = {
  home: { d: ['M3.5 10.2 12 3.6l8.5 6.6', 'M5.8 9v10.2a.8.8 0 0 0 .8.8h10.8a.8.8 0 0 0 .8-.8V9'] },
  history: { d: ['M4.5 5.5h15', 'M4.5 12h15', 'M4.5 18.5h9'] },
  person: { d: ['M12 11.2a3.6 3.6 0 1 0 0-7.2 3.6 3.6 0 0 0 0 7.2Z', 'M4.8 20.4c0-3.4 3.2-5.6 7.2-5.6s7.2 2.2 7.2 5.6'] },
  plus: { d: ['M12 5v14', 'M5 12h14'] },
  camera: {
    d: ['M3.6 8.4h3.2l1.4-2.2h7.6l1.4 2.2h3.2v10a1 1 0 0 1-1 1H4.6a1 1 0 0 1-1-1v-10Z'],
    extra: 'dot',
  },
  file: { d: ['M6.5 3.5h7l4.5 4.5v12a.9.9 0 0 1-.9.9H6.5a.9.9 0 0 1-.9-.9V4.4a.9.9 0 0 1 .9-.9Z', 'M13.2 3.6V8.3h4.6'] },
  card: { extra: 'card' },
  chart: { d: ['M4.5 19.5h15', 'M7.5 19.5V11', 'M12 19.5V5.5', 'M16.5 19.5v-5.5'] },
  target: { d: ['M12 20.5a8.5 8.5 0 1 0 0-17 8.5 8.5 0 0 0 0 17Z', 'M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z'], extra: 'dot' },
  chat: { d: ['M4.5 6.2a1.6 1.6 0 0 1 1.6-1.6h11.8a1.6 1.6 0 0 1 1.6 1.6v8.4a1.6 1.6 0 0 1-1.6 1.6H9.4L5.2 20v-3.8a1.6 1.6 0 0 1-.7-1.3V6.2Z'] },
  check: { d: ['M4.8 12.6 9.5 17.3 19.2 7.2'] },
  alert: { d: ['M12 4.2 21 19.4H3L12 4.2Z', 'M12 10v4'], extra: 'dot' },
  lock: { d: ['M8 10.4V7.8a4 4 0 1 1 8 0v2.6', 'M5.8 10.4h12.4v9.2H5.8z'] },
  chevronRight: { d: ['M9.5 5.5 16 12l-6.5 6.5'] },
  chevronLeft: { d: ['M14.5 5.5 8 12l6.5 6.5'] },
  chevronDown: { d: ['M5.5 9.5 12 16l6.5-6.5'] },
  close: { d: ['M6 6l12 12', 'M18 6 6 18'] },
  trash: { d: ['M4.8 6.6h14.4', 'M9.4 6.6V4.4h5.2v2.2', 'M6.8 6.6l.9 13h8.6l.9-13'] },
  edit: { d: ['M4.6 19.4h3.3L19 8.3a1.6 1.6 0 0 0 0-2.3l-1-1a1.6 1.6 0 0 0-2.3 0L4.6 16.1v3.3Z'] },
  sparkle: { d: ['M12 3.5l1.9 5.1 5.1 1.9-5.1 1.9L12 17.5l-1.9-5.1L5 10.5l5.1-1.9L12 3.5Z'] },
  fridge: { d: ['M6.5 3.5h11a1 1 0 0 1 1 1v15a1 1 0 0 1-1 1h-11a1 1 0 0 1-1-1v-15a1 1 0 0 1 1-1Z', 'M5.5 10.5h13', 'M9 6.5v1.8', 'M9 13v2.8'] },
  arrowUp: { d: ['M12 19V5', 'M6.5 10.5 12 5l5.5 5.5'] },
  arrowDown: { d: ['M12 5v14', 'M6.5 13.5 12 19l5.5-5.5'] },
};

export function Icon({
  name,
  size = 22,
  tint = color.ink,
  strokeWidth = 1.7,
}: {
  name: IconName;
  size?: number;
  tint?: string;
  strokeWidth?: number;
}) {
  const spec = PATHS[name];

  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      {spec.extra === 'card' ? (
        <>
          <Rect x={3} y={5.6} width={18} height={12.8} rx={2.4} stroke={tint} strokeWidth={strokeWidth} />
          <Path d="M3 9.8h18" stroke={tint} strokeWidth={strokeWidth} strokeLinecap="round" />
        </>
      ) : null}

      {spec.d?.map((d) => (
        <Path
          key={d}
          d={d}
          stroke={tint}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ))}

      {spec.extra === 'dot' ? (
        <Circle
          cx={12}
          cy={name === 'alert' ? 16.6 : name === 'camera' ? 13.2 : 12}
          r={name === 'camera' ? 3.4 : name === 'target' ? 1.3 : 0.95}
          stroke={name === 'camera' ? tint : undefined}
          strokeWidth={name === 'camera' ? strokeWidth : undefined}
          fill={name === 'camera' ? 'none' : tint}
        />
      ) : null}
    </Svg>
  );
}
