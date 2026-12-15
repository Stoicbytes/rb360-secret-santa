import { router } from 'expo-router';
import React, { useState } from 'react';
import { Btn, Card, Field, Screen, T } from '@/components/ui';
import { supabase } from '@/lib/supabase';
import { useStore } from '@/data/store';

/** Landing page for the password-reset email. Supabase signs the user in from the link first. */
export default function Reset() {
  const { updatePassword, signOut } = useStore();
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    if (pw.length < 8) return setError('Use at least 8 characters.');
    if (pw !== pw2) return setError("Those two passwords don't match.");
    setBusy(true);
    const { data } = await supabase.auth.getSession();
    if (!data.session) {
      setBusy(false);
      return setError('This reset link has expired. Request a new one from the login page.');
    }
    const r = await updatePassword(pw);
    setBusy(false);
    if (!r.ok) return setError(r.error);
    setDone(true);
  };

  if (done) {
    return (
      <Screen nav={false}>
        <Card tone="mint" style={{ marginTop: 60 }}>
          <T font="display" size={26} center>
            Password changed! 🎉
          </T>
          <Btn label="Take me in" onPress={() => router.replace('/home')} />
          <Btn
            label="Log out instead"
            variant="white"
            small
            onPress={async () => {
              await signOut();
              router.replace('/');
            }}
          />
        </Card>
      </Screen>
    );
  }
  return (
    <Screen nav={false}>
      <Card style={{ marginTop: 60 }}>
        <T font="display" size={26}>
          Choose a new password 🔑
        </T>
        <Field label="New password" value={pw} onChangeText={setPw} secureTextEntry placeholder="8+ characters" autoComplete="new-password" />
        <Field label="Type it again" value={pw2} onChangeText={setPw2} secureTextEntry error={error} onSubmitEditing={submit} />
        <Btn label={busy ? 'Saving…' : 'Save password'} onPress={submit} disabled={busy} />
        <Btn label="Back to login" variant="white" small onPress={() => router.replace('/')} />
      </Card>
    </Screen>
  );
}
