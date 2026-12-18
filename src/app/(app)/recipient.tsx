import { Redirect, router } from 'expo-router';
import React from 'react';
import { View } from 'react-native';
import { Character } from '@/components/Character';
import { Floaty } from '@/components/Effects';
import { GiftCard } from '@/components/GiftCard';
import { Btn, Card, Screen, T } from '@/components/ui';
import { inr, useStore } from '@/data/store';
import { C } from '@/theme';

/** Only ever shows the wishlist of the one person the signed-in user drew. */
export default function Recipient() {
  const { me, recipient, drawn } = useStore();
  if (!me) return null;
  if (!drawn || !recipient) return <Redirect href="/reveal" />;

  const total = recipient.gifts.reduce((sum, g) => sum + (g.price ?? 0), 0);
  return (
    <Screen>
      <View style={{ alignItems: 'center', gap: 4, paddingTop: 6 }}>
        <Floaty amount={6} tilt={3}>
          <Character index={recipient.character} photo={recipient.photoUrl} size={110} />
        </Floaty>
        <T font="display" size={32} color={C.gold} center>
          {recipient.name}'s wishlist
        </T>
        <T font="bold" size={15} color={C.cream} center>
          Pick one (or mix and match!) 🎄
        </T>
      </View>

      {recipient.gifts.map((g, i) => (
        <GiftCard key={g.id} gift={g} index={i} delay={i * 90} />
      ))}

      {total > 0 ? (
        <Card tone="gold" delay={350}>
          <T font="bold" size={15} center color="#5a4a10">
            All three together come to about {inr(total)}.
          </T>
        </Card>
      ) : null}

      <Btn label="← Back to my reveal" variant="white" onPress={() => router.replace('/reveal')} />
    </Screen>
  );
}
