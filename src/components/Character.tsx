import React from 'react';
import { Image, View } from 'react-native';
import Svg, { Circle, Ellipse, G, Path, Polygon, Rect } from 'react-native-svg';

const INK = '#10281b';
const sw = 3;

type Spec = { bg: string; skin: string; hair: string; hat: string; hatColor: string };

// 12 hand-built cartoon characters, one per default team member.
export const SPECS: Spec[] = [
  { bg: '#ff8a8a', skin: '#ffd9b8', hair: '#3b2314', hat: 'santa', hatColor: '#e8404a' },
  { bg: '#9be3b5', skin: '#f2c093', hair: '#1c1c1c', hat: 'elf', hatColor: '#2fa866' },
  { bg: '#ffd36b', skin: '#e9b48a', hair: '#5a2a14', hat: 'antlers', hatColor: '#8b5a2b' },
  { bg: '#9fd4ff', skin: '#ffdcc2', hair: '#c9772b', hat: 'beanie', hatColor: '#3b82f6' },
  { bg: '#d9b8ff', skin: '#c98e63', hair: '#161616', hat: 'crown', hatColor: '#ffc83d' },
  { bg: '#ffb3d1', skin: '#f6cba4', hair: '#7a3b1d', hat: 'earmuffs', hatColor: '#e8404a' },
  { bg: '#b6f0d3', skin: '#ffe0c4', hair: '#2a2a2a', hat: 'tree', hatColor: '#2fa866' },
  { bg: '#ffe08a', skin: '#e2a679', hair: '#151515', hat: 'tophat', hatColor: '#222' },
  { bg: '#ff9f80', skin: '#ffd6b3', hair: '#a23b1c', hat: 'party', hatColor: '#a855f7' },
  { bg: '#8be0e0', skin: '#d99d70', hair: '#1c1008', hat: 'santa', hatColor: '#2f6fe0' },
  { bg: '#f5c0ff', skin: '#ffe3cf', hair: '#e9b949', hat: 'snow', hatColor: '#ffffff' },
  { bg: '#ffc7a0', skin: '#c68a5e', hair: '#0d0d0d', hat: 'gingerbread', hatColor: '#c8793a' },
];

function Hat({ kind, color }: { kind: string; color: string }) {
  switch (kind) {
    case 'santa':
      return (
        <G>
          <Path d="M22 44 Q26 12 56 12 Q80 14 80 44 Z" fill={color} stroke={INK} strokeWidth={sw} strokeLinejoin="round" />
          <Rect x={18} y={38} width={66} height={13} rx={7} fill="#fff" stroke={INK} strokeWidth={sw} />
          <Circle cx={74} cy={14} r={8} fill="#fff" stroke={INK} strokeWidth={sw} />
        </G>
      );
    case 'elf':
      return (
        <G>
          <Path d="M24 44 Q30 22 62 6 Q58 28 78 44 Z" fill={color} stroke={INK} strokeWidth={sw} strokeLinejoin="round" />
          <Rect x={20} y={39} width={62} height={11} rx={5} fill="#ffc83d" stroke={INK} strokeWidth={sw} />
          <Circle cx={63} cy={7} r={6} fill="#ffc83d" stroke={INK} strokeWidth={sw} />
        </G>
      );
    case 'antlers':
      return (
        <G stroke={color} strokeWidth={6} strokeLinecap="round" fill="none">
          <Path d="M32 34 L22 14 M26 22 L14 20 M24 18 L26 6" stroke={INK} strokeWidth={10} />
          <Path d="M70 34 L80 14 M76 22 L88 20 M78 18 L76 6" stroke={INK} strokeWidth={10} />
          <Path d="M32 34 L22 14 M26 22 L14 20 M24 18 L26 6" />
          <Path d="M70 34 L80 14 M76 22 L88 20 M78 18 L76 6" />
        </G>
      );
    case 'beanie':
      return (
        <G>
          <Path d="M22 44 Q24 14 51 14 Q78 14 80 44 Z" fill={color} stroke={INK} strokeWidth={sw} strokeLinejoin="round" />
          <Rect x={19} y={38} width={64} height={13} rx={6} fill="#fff" stroke={INK} strokeWidth={sw} />
          <Path d="M38 38 L36 20 M52 38 L52 16 M66 38 L68 20" stroke="#fff" strokeWidth={4} opacity={0.6} />
          <Circle cx={51} cy={11} r={7} fill="#ffc83d" stroke={INK} strokeWidth={sw} />
        </G>
      );
    case 'crown':
      return (
        <Polygon
          points="26,44 24,18 38,30 51,12 64,30 78,18 76,44"
          fill={color}
          stroke={INK}
          strokeWidth={sw}
          strokeLinejoin="round"
        />
      );
    case 'earmuffs':
      return (
        <G>
          <Path d="M22 50 Q22 12 51 12 Q80 12 80 50" fill="none" stroke={INK} strokeWidth={9} strokeLinecap="round" />
          <Path d="M22 50 Q22 12 51 12 Q80 12 80 50" fill="none" stroke="#bbb" strokeWidth={4} strokeLinecap="round" />
          <Circle cx={21} cy={56} r={11} fill={color} stroke={INK} strokeWidth={sw} />
          <Circle cx={81} cy={56} r={11} fill={color} stroke={INK} strokeWidth={sw} />
        </G>
      );
    case 'tree':
      return (
        <G>
          <Polygon points="51,0 66,18 58,18 72,34 60,34 76,48 26,48 42,34 30,34 44,18 36,18" fill={color} stroke={INK} strokeWidth={sw} strokeLinejoin="round" />
          <Polygon points="51,-2 54,5 61,5 56,9 58,16 51,12 44,16 46,9 41,5 48,5" fill="#ffc83d" stroke={INK} strokeWidth={2} />
        </G>
      );
    case 'tophat':
      return (
        <G>
          <Rect x={30} y={4} width={42} height={36} rx={4} fill={color} stroke={INK} strokeWidth={sw} />
          <Rect x={30} y={26} width={42} height={8} fill="#e8404a" />
          <Rect x={18} y={36} width={66} height={10} rx={5} fill={color} stroke={INK} strokeWidth={sw} />
        </G>
      );
    case 'party':
      return (
        <G>
          <Polygon points="51,0 70,44 32,44" fill={color} stroke={INK} strokeWidth={sw} strokeLinejoin="round" />
          <Path d="M42 28 L60 28 M38 38 L64 38" stroke="#ffc83d" strokeWidth={4} />
          <Circle cx={51} cy={2} r={6} fill="#ffc83d" stroke={INK} strokeWidth={sw} />
        </G>
      );
    case 'snow':
      return (
        <G>
          <Path d="M22 46 Q18 18 51 14 Q84 18 80 46 Q66 38 51 44 Q36 38 22 46 Z" fill="#fff" stroke={INK} strokeWidth={sw} strokeLinejoin="round" />
          <Circle cx={38} cy={28} r={3} fill="#cfe9ff" />
          <Circle cx={60} cy={24} r={3} fill="#cfe9ff" />
          <Circle cx={51} cy={34} r={3} fill="#cfe9ff" />
        </G>
      );
    case 'gingerbread':
      return (
        <G fill="#fff" stroke={INK} strokeWidth={2}>
          <Path d="M28 34 Q36 24 44 34 Q51 22 58 34 Q66 24 74 34" fill="none" strokeWidth={5} stroke="#fff" strokeLinecap="round" />
        </G>
      );
    default:
      return null;
  }
}

/** Shows the member's photo when the admin has set one, otherwise their cartoon. */
export function Character({ index, size = 64, ring = true, photo }: { index: number; size?: number; ring?: boolean; photo?: string | null }) {
  if (photo) {
    return (
      <View style={{ width: size, height: size, borderRadius: size / 2, borderWidth: Math.max(2, size / 34), borderColor: INK, overflow: 'hidden', backgroundColor: '#fff' }}>
        <Image source={{ uri: photo }} style={{ width: '100%', height: '100%' }} resizeMode="cover" accessibilityLabel="Profile photo" />
      </View>
    );
  }
  const s = SPECS[((index % 12) + 12) % 12];
  const ginger = s.hat === 'gingerbread';
  return (
    <Svg width={size} height={size} viewBox="0 0 102 102">
      {ring && <Circle cx={51} cy={51} r={48} fill={s.bg} stroke={INK} strokeWidth={sw} />}
      {/* hair behind the face */}
      {!['antlers', 'tophat'].includes(s.hat) || true ? (
        <Ellipse cx={51} cy={54} rx={32} ry={31} fill={ginger ? '#a8622a' : s.hair} stroke={INK} strokeWidth={sw} />
      ) : null}
      {/* face */}
      <Ellipse cx={51} cy={62} rx={28} ry={26} fill={ginger ? s.hatColor : s.skin} stroke={INK} strokeWidth={sw} />
      {/* fringe */}
      {!ginger && (
        <Path d="M25 56 Q30 36 51 36 Q72 36 77 56 Q64 44 51 46 Q38 44 25 56 Z" fill={s.hair} stroke={INK} strokeWidth={sw} strokeLinejoin="round" />
      )}
      {/* eyes */}
      <Circle cx={39} cy={62} r={5.5} fill={INK} />
      <Circle cx={63} cy={62} r={5.5} fill={INK} />
      <Circle cx={41} cy={60} r={2} fill="#fff" />
      <Circle cx={65} cy={60} r={2} fill="#fff" />
      {/* cheeks */}
      <Ellipse cx={30} cy={72} rx={6} ry={4} fill="#ff7b8a" opacity={0.55} />
      <Ellipse cx={72} cy={72} rx={6} ry={4} fill="#ff7b8a" opacity={0.55} />
      {/* smile */}
      <Path d="M41 74 Q51 86 61 74 Q51 78 41 74 Z" fill="#8a1f2b" stroke={INK} strokeWidth={2.5} strokeLinejoin="round" />
      {s.hat === 'antlers' && <Circle cx={51} cy={70} r={4.5} fill="#e8404a" stroke={INK} strokeWidth={2} />}
      <Hat kind={s.hat} color={s.hatColor} />
    </Svg>
  );
}
