import React from 'react';
import { Image, View } from 'react-native';
import { Gift, inr } from '@/data/store';
import { C } from '@/theme';
import { Btn, Card, Pill, T } from './ui';

const EMOJI = ['🎁', '🧸', '🎀', '🌟'];
const BG = ['#ffd6d6', '#d4f5e0', '#fff0b3', '#d6ecff', '#f0dcff', '#ffe2cc'];

// Placeholder art when there's no photo: pick an emoji that matches the gift's name.
const KEYWORDS: [RegExp, string][] = [
  [/sock/i, '🧦'], [/candle/i, '🕯️'], [/bottle|flask/i, '🥤'], [/plant|succulent|cactus/i, '🪴'],
  [/speaker/i, '🔊'], [/earbud|headphone/i, '🎧'], [/chocolate|cocoa|choco/i, '🍫'], [/note ?book|diary|pen/i, '📓'],
  [/phone|stand/i, '📱'], [/game|board|cards?/i, '🎲'], [/scarf|muffler/i, '🧣'], [/frame|photo/i, '🖼️'],
  [/tote|bag/i, '👜'], [/light|lamp/i, '✨'], [/mug|cup|coffee|tea/i, '☕'], [/puzzle/i, '🧩'],
  [/cookie|bak|cake/i, '🍪'], [/humidif|diffuser/i, '💨'], [/pyjama|pajama|shirt|hoodie|sweater/i, '👕'],
  [/book/i, '📚'], [/watch/i, '⌚'], [/perfume|scent/i, '🌸'], [/hamper|box|gift/i, '🎁'],
];
const emojiFor = (title: string, index: number) =>
  KEYWORDS.find(([re]) => re.test(title))?.[1] ?? EMOJI[(title.length + index) % EMOJI.length];

export function GiftArt({ gift, index, size = 84 }: { gift: Gift; index: number; size?: number }) {
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: 18,
        borderWidth: 3,
        borderColor: C.ink,
        backgroundColor: BG[index % BG.length],
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden',
      }}
    >
      {gift.imageUrl ? (
        <Image source={{ uri: gift.imageUrl }} style={{ width: '100%', height: '100%' }} resizeMode="cover" accessibilityLabel={`Photo of ${gift.title}`} />
      ) : (
        <T size={size * 0.5}>{emojiFor(gift.title, index)}</T>
      )}
    </View>
  );
}

export function GiftCard({
  gift,
  index,
  onEdit,
  onDelete,
  delay = 0,
}: {
  gift: Gift;
  index: number;
  onEdit?: () => void;
  onDelete?: () => void;
  delay?: number;
}) {
  return (
    <Card delay={delay}>
      <View style={{ flexDirection: 'row', gap: 12 }}>
        <GiftArt gift={gift} index={index} />
        <View style={{ flex: 1, gap: 4 }}>
          <T font="bold" size={12} color={C.greyText}>
            GIFT #{index + 1}
          </T>
          <T font="display" size={21}>
            {gift.title}
          </T>
          {gift.price != null ? <Pill label={`≈ ${inr(gift.price)}`} tone="gold" /> : null}
        </View>
      </View>
      {gift.description ? (
        <T size={15} color="#3d5446">
          {gift.description}
        </T>
      ) : null}
      {onEdit || onDelete ? (
        <View style={{ flexDirection: 'row', gap: 10 }}>
          {onEdit ? <Btn label="Edit ✏️" variant="white" small onPress={onEdit} style={{ flex: 1 }} /> : null}
          {onDelete ? <Btn label="Delete 🗑️" variant="white" small onPress={onDelete} style={{ flex: 1 }} /> : null}
        </View>
      ) : null}
    </Card>
  );
}
