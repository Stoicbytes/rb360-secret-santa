import { router, useLocalSearchParams } from 'expo-router';
import React, { useState } from 'react';
import { View } from 'react-native';
import { Character } from '@/components/Character';
import { Floaty } from '@/components/Effects';
import { Btn, Card, Field, Screen, T } from '@/components/ui';
import { useStore } from '@/data/store';
import { C } from '@/theme';

/** Where an invited teammate lands from Deva's link: pick a password, join the party. */
export default function Join() {
  const { name, id } = useLocalSearchParams<{ name?: string; id?: string }>();
  const { members, signIn } = useStore();
  const member = members.find((m) => m.id === id) ?? members.find((m) => m.name === name);
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [error, setError] = useState<string | null>(null);

  if (!member) {
    return (
      <Screen nav={false}>
        <Card tone="red" style={{ marginTop: 40 }}>
          <T font="display" size={26} center>
            This invite link has melted 🫠
          </T>
          <T size={16} center>
            It may have expired or already been used. Ask Deva for a fresh one.
          </T>
          <Btn label="Back to login" variant="white" onPress={() => router.replace('/')} />
        </Card>
      </Screen>
    );
  }

  const submit = () => {
    if (pw.length < 8) return setError('Use at least 8 characters.');
    if (pw !== pw2) return setError("Those two passwords don't match.");
    signIn(member.id);
    router.replace('/home');
  };

  return (
    <Screen nav={false}>
      <View style={{ alignItems: 'center', paddingTop: 24, gap: 6 }}>
        <Floaty amount={9} tilt={3}>
          <Character index={member.character} size={130} />
        </Floaty>
        <T font="display" size={34} color={C.gold} center>
          Welcome, {member.name}!
        </T>
        <T font="bold" size={16} color={C.cream} center>
          You've been invited to RB360 Secret Santa 🎄
        </T>
      </View>
      <Card delay={150}>
        <T font="display" size={22}>
          Choose a password
        </T>
        <Field label="Password" value={pw} onChangeText={setPw} secureTextEntry placeholder="8+ characters" autoComplete="new-password" />
        <Field label="Type it again" value={pw2} onChangeText={setPw2} secureTextEntry placeholder="Same again" error={error} onSubmitEditing={submit} />
        <Btn label="Join the party! 🎉" onPress={submit} />
      </Card>
    </Screen>
  );
}
