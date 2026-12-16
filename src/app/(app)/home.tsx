import { router } from 'expo-router';
import React from 'react';
import { Pressable, View } from 'react-native';
import { Character } from '@/components/Character';
import { Floaty } from '@/components/Effects';
import { Header } from '@/components/Header';
import { Btn, Card, Pill, ProgressBar, Screen, T } from '@/components/ui';
import { useStore } from '@/data/store';
import { C } from '@/theme';

function Dots({ filled }: { filled: number }) {
  return (
    <View style={{ flexDirection: 'row', gap: 8 }}>
      {[0, 1, 2].map((i) => (
        <View
          key={i}
          style={{ width: 34, height: 34, borderRadius: 12, borderWidth: 3, borderColor: C.ink, backgroundColor: i < filled ? C.gold : '#fff', alignItems: 'center', justifyContent: 'center' }}
        >
          <T size={16}>{i < filled ? '🎁' : ''}</T>
        </View>
      ))}
    </View>
  );
}

export default function Home() {
  const { me, members, gifts, readyCount, drawn, setCharacter } = useStore();
  if (!me) return null;
  const waiting = members.length - readyCount;

  let cta: { title: string; body: string; label: string; to: '/wishlist' | '/reveal' | '/team'; tone: 'gold' | 'mint' | 'sky' };
  if (drawn) cta = { title: 'The event has started! 🎉', body: 'Your Secret Santa person is waiting inside a gift box.', label: 'Open my gift box!', to: '/reveal', tone: 'mint' };
  else if (me.ready) cta = { title: "You're all set! ✅", body: `Waiting for ${waiting} more ${waiting === 1 ? 'teammate' : 'teammates'}. Deva starts the event once everyone is ready.`, label: 'See who is ready', to: '/team', tone: 'sky' };
  else if (gifts.length === 3) cta = { title: 'Three gifts, nice! 🌟', body: 'Tap "I\'m Ready" on your wishlist page to lock them in.', label: "Go say I'm ready", to: '/wishlist', tone: 'gold' };
  else cta = { title: `Add ${3 - gifts.length} more ${3 - gifts.length === 1 ? 'gift' : 'gifts'} to your wishlist`, body: 'Your Secret Santa needs ideas! Three gifts, big or small.', label: 'Build my wishlist', to: '/wishlist', tone: 'gold' };

  return (
    <Screen>
      <Header title={`Hi, ${me.name}!`} subtitle={me.role === 'admin' ? 'Event admin 👑' : 'Team elf'} />

      <Card tone={cta.tone} delay={50}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <Floaty amount={6} tilt={5}>
            <T size={54}>{drawn ? '🎁' : me.ready ? '😎' : '✍️'}</T>
          </Floaty>
          <View style={{ flex: 1, gap: 4 }}>
            <T font="display" size={22}>
              {cta.title}
            </T>
            <T size={15} color="#3d5446">
              {cta.body}
            </T>
          </View>
        </View>
        <Btn label={cta.label} variant={drawn ? 'green' : 'red'} onPress={() => router.replace(cta.to)} />
      </Card>

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 16 }}>
        <Card style={{ flexGrow: 1, flexBasis: 240 }} delay={120}>
          <T font="bold" size={14} color={C.greyText}>
            MY WISHLIST
          </T>
          <Dots filled={gifts.length} />
          <Pill label={me.ready ? 'Locked in 🔒' : `${gifts.length} / 3 added`} tone={me.ready ? 'green' : 'gold'} />
        </Card>

        <Card style={{ flexGrow: 1, flexBasis: 240 }} delay={180}>
          <T font="bold" size={14} color={C.greyText}>
            TEAM READY
          </T>
          <T font="display" size={34}>
            {readyCount} / {members.length}
          </T>
          <ProgressBar value={readyCount} max={members.length} />
        </Card>

        <Card style={{ flexGrow: 1, flexBasis: 240 }} delay={240}>
          <T font="bold" size={14} color={C.greyText}>
            THE EVENT
          </T>
          <T font="display" size={24}>
            {drawn ? 'Started! 🎉' : 'Not yet ⏳'}
          </T>
          <Pill label={drawn ? 'Check your reveal' : `${waiting} still to ready up`} tone={drawn ? 'green' : 'grey'} />
        </Card>
      </View>

      {drawn ? (
        <Card tone="gold" delay={270}>
          <T font="display" size={22}>
            Secret missions 🎯
          </T>
          <T size={14} color="#3d5446">
            Give 3 fun tasks to your person, and see the ones your Secret Santa sends you. On Christmas Eve, all Santas are revealed!
          </T>
          <Btn label="Open missions" variant="gold" small onPress={() => router.replace('/missions')} />
        </Card>
      ) : null}

      <Card delay={300}>
        <T font="display" size={22}>
          Pick your look 🎨
        </T>
        <T size={14} color={C.greyText}>
          Your cartoon shows up on the team page.
        </T>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'center' }}>
          {Array.from({ length: 12 }, (_, i) => (
            <Pressable
              key={i}
              accessibilityLabel={`Character ${i + 1}`}
              onPress={() => setCharacter(i)}
              style={({ pressed }) => ({
                padding: 3,
                borderRadius: 40,
                borderWidth: 3,
                borderColor: me.character === i ? C.red : 'transparent',
                transform: [{ scale: pressed ? 0.9 : me.character === i ? 1.08 : 1 }],
              })}
            >
              <Character index={i} size={54} />
            </Pressable>
          ))}
        </View>
      </Card>
    </Screen>
  );
}
