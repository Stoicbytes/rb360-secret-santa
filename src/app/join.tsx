import { Redirect, router } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Platform, View } from 'react-native';
import { Character } from '@/components/Character';
import { Floaty } from '@/components/Effects';
import { Btn, Card, Field, Screen, T } from '@/components/ui';
import { useStore } from '@/data/store';
import { C } from '@/theme';

/** The invite token travels in the link's #fragment, so it never reaches server logs. */
function readToken(): string {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return '';
  return window.location.hash.replace(/^#/, '').trim();
}

/** Where an invited teammate lands from Deva's link: add an email and password, join the party. */
export default function Join() {
  const { status, peekInvite, signUp } = useStore();
  const [token] = useState(readToken);
  const [invite, setInvite] = useState<{ name: string; character: number } | null | undefined>(undefined);
  const [email, setEmail] = useState('');
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [errors, setErrors] = useState<{ email?: string; pw?: string; form?: string }>({});
  const [busy, setBusy] = useState(false);
  const [confirmMail, setConfirmMail] = useState(false);

  useEffect(() => {
    let alive = true;
    if (!token) setInvite(null);
    else peekInvite(token).then((i) => alive && setInvite(i));
    return () => {
      alive = false;
    };
  }, [token, peekInvite]);

  if (status === 'in') return <Redirect href="/home" />;
  if (invite === undefined) return <Screen nav={false}><View style={{ height: 300 }} /></Screen>;

  if (!invite) {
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

  const submit = async () => {
    if (busy) return;
    const next: typeof errors = {};
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) next.email = 'Enter a valid email address.';
    if (pw.length < 8) next.pw = 'Use at least 8 characters.';
    else if (pw !== pw2) next.pw = "Those two passwords don't match.";
    if (next.email || next.pw) return setErrors(next);
    setErrors({});
    setBusy(true);
    const r = await signUp(token, email, pw);
    setBusy(false);
    if (!r.ok) return setErrors({ form: r.error });
    if (r.needsConfirm) setConfirmMail(true);
    else if (typeof window !== 'undefined') window.history.replaceState(null, '', '/join'); // drop the used token from the address bar
  };

  if (confirmMail) {
    return (
      <Screen nav={false}>
        <Card tone="mint" style={{ marginTop: 40 }}>
          <T font="display" size={26} center>
            Check your inbox 📬
          </T>
          <T size={16} center>
            We sent a confirmation link to {email.trim()}. Open it, then log in here.
          </T>
          <Btn label="Go to login" onPress={() => router.replace('/')} />
        </Card>
      </Screen>
    );
  }

  return (
    <Screen nav={false}>
      <View style={{ alignItems: 'center', paddingTop: 24, gap: 6 }}>
        <Floaty amount={9} tilt={3}>
          <Character index={invite.character} size={130} />
        </Floaty>
        <T font="display" size={34} color={C.gold} center>
          Welcome, {invite.name}!
        </T>
        <T font="bold" size={16} color={C.cream} center>
          You've been invited to RB360 Secret Santa 🎄
        </T>
      </View>
      <Card delay={150}>
        <T font="display" size={22}>
          Set up your login
        </T>
        <Field label="Your email" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" autoComplete="email" placeholder="you@company.com" error={errors.email} />
        <Field label="Password" value={pw} onChangeText={setPw} secureTextEntry placeholder="8+ characters" autoComplete="new-password" />
        <Field label="Type it again" value={pw2} onChangeText={setPw2} secureTextEntry placeholder="Same again" error={errors.pw} onSubmitEditing={submit} />
        {errors.form ? (
          <T font="bold" size={14} color={C.redDark} center>
            {errors.form}
          </T>
        ) : null}
        <Btn label={busy ? 'Joining…' : 'Join the party! 🎉'} onPress={submit} disabled={busy} />
      </Card>
    </Screen>
  );
}
