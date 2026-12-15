import { Redirect } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Floaty } from '@/components/Effects';
import { Btn, Card, Field, Screen, Sheet, T, Toast, useToast } from '@/components/ui';
import { useStore } from '@/data/store';
import { C } from '@/theme';

export default function Login() {
  const { status, notice, signIn, sendReset } = useStore();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [forgot, setForgot] = useState(false);
  const [resetEmail, setResetEmail] = useState('');
  const [resetError, setResetError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const toast = useToast();

  if (status === 'in' || status === 'noprofile') return <Redirect href="/home" />;

  const submit = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    const r = await signIn(email, password);
    setBusy(false);
    if (!r.ok) setError(r.error);
  };

  const sendLink = async () => {
    if (!resetEmail.trim()) return setResetError('Type your email first.');
    setResetError(null);
    const r = await sendReset(resetEmail);
    if (!r.ok) return setResetError(r.error);
    setForgot(false);
    toast.show('If that email has an account, a reset link is on its way 📬');
  };

  return (
    <Screen nav={false}>
      <Toast message={toast.msg ?? notice} />
      <View style={{ alignItems: 'center', paddingTop: 18, gap: 4 }}>
        <Floaty amount={10} tilt={4} duration={1800}>
          <T size={92}>🎅</T>
        </Floaty>
        <T font="display" size={44} color={C.gold} center style={{ textShadowColor: C.ink, textShadowOffset: { width: 0, height: 4 }, textShadowRadius: 0 }}>
          RB360
        </T>
        <T font="display" size={32} color={C.cream} center style={{ marginTop: -4 }}>
          Secret Santa
        </T>
        <T font="bold" size={16} color={C.mint} center style={{ marginTop: 6 }}>
          Shhh… who has YOU? 🤫
        </T>
      </View>

      <Card delay={150}>
        <T font="display" size={24}>
          Hop in, elf!
        </T>
        <Field label="Email" value={email} onChangeText={setEmail} placeholder="you@company.com" autoCapitalize="none" keyboardType="email-address" autoComplete="email" />
        <Field
          label="Password"
          value={password}
          onChangeText={setPassword}
          placeholder="••••••••"
          secureTextEntry
          autoComplete="current-password"
          onSubmitEditing={submit}
          error={error}
        />
        <Btn label={busy ? 'Checking the list…' : "Let's go! 🎁"} onPress={submit} disabled={busy} />
        <Pressable
          onPress={() => {
            setResetEmail(email);
            setResetError(null);
            setForgot(true);
          }}
          accessibilityRole="link"
          style={{ alignSelf: 'center', padding: 6 }}
        >
          <T font="bold" size={15} color={C.redDark} style={{ textDecorationLine: 'underline' }}>
            Forgot your password?
          </T>
        </Pressable>
        <T size={13} color={C.greyText} center>
          Accounts are by invitation only. Ask Deva for your join link.
        </T>
      </Card>

      <Sheet visible={forgot} onClose={() => setForgot(false)}>
        <T font="display" size={26} center>
          Reset your password 📬
        </T>
        <T size={15} center color="#3d5446">
          Type your email and we'll send you a link to choose a new password.
        </T>
        <Field label="Email" value={resetEmail} onChangeText={setResetEmail} autoCapitalize="none" keyboardType="email-address" error={resetError} onSubmitEditing={sendLink} />
        <Btn label="Send the link" variant="gold" onPress={sendLink} />
        <Btn label="Cancel" variant="white" small onPress={() => setForgot(false)} />
      </Sheet>
    </Screen>
  );
}
