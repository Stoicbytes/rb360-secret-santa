import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Image, View } from 'react-native';
import Animated, { FadeInDown, ZoomIn } from 'react-native-reanimated';
import { Character } from '@/components/Character';
import { Confetti, Floaty, Wiggle } from '@/components/Effects';
import { Header } from '@/components/Header';
import { Btn, Card, Confirm, Field, Screen, Sheet, T, Toast, useToast } from '@/components/ui';
import { GiftPost, useStore } from '@/data/store';
import { C } from '@/theme';

const MAX_BYTES = 5 * 1024 * 1024;
const OK_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

const countdown = (ms: number) => {
  const m = Math.max(0, Math.floor(ms / 60000));
  const d = Math.floor(m / 1440);
  const h = Math.floor((m % 1440) / 60);
  return `${d}d ${h}h ${m % 60}m`;
};
const when = (t: number) => new Date(t).toLocaleString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

export default function Christmas() {
  const { me, members, drawn, revealAt, revealOpen, reveal, posts, refresh, postGift, deletePost } = useStore();
  const [now, setNow] = useState(Date.now());
  const [shown, setShown] = useState(false);
  const [boom, setBoom] = useState(0);
  const [writing, setWriting] = useState(false);
  const [note, setNote] = useState('');
  const [photo, setPhoto] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState<GiftPost | null>(null);
  const toast = useToast();

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 15000);
    return () => clearInterval(t);
  }, []);
  // When the clock passes the reveal time, ask the server (it is the one that decides).
  useEffect(() => {
    if (!revealOpen && revealAt && now >= revealAt) refresh();
  }, [now, revealAt, revealOpen, refresh]);

  if (!me) return null;
  const back = <Btn label="← Back" variant="white" small onPress={() => router.replace('/reveal')} />;

  if (!drawn) {
    return (
      <Screen>
        <Header title="Big reveal" subtitle="After the draw 🔒" />
        <Card tone="sky">
          <T size={16} center>
            The big reveal opens after the draw and the missions.
          </T>
          {back}
        </Card>
      </Screen>
    );
  }

  if (!revealOpen) {
    return (
      <Screen>
        <Header title="Big reveal" subtitle="Coming soon 🎄" />
        <Card tone="gold" style={{ alignItems: 'center', paddingVertical: 24 }}>
          <Floaty amount={8} tilt={5}>
            <T size={70}>🎅</T>
          </Floaty>
          <T font="display" size={26} center>
            Everyone's Santa, all at once!
          </T>
          {revealAt ? (
            <>
              <T size={15} center color="#5a4a10">
                Opens {when(revealAt)}
              </T>
              <T font="display" size={40} color={C.redDark}>
                {countdown(revealAt - now)}
              </T>
            </>
          ) : null}
          <Btn label="🎉 Reveal all Santas" disabled />
          <T size={13} center color={C.greyText}>
            Until then, keep doing missions and staying sneaky 🤫
          </T>
          {back}
        </Card>
      </Screen>
    );
  }

  const byName = (id: string) => members.find((m) => m.id === id);
  const ranking = [...reveal].sort((a, b) => b.completed - a.completed);
  const topScore = ranking[0]?.completed ?? 0;

  const pick = async () => {
    try {
      const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.8 });
      if (res.canceled || !res.assets?.[0]) return;
      const a = res.assets[0];
      if (a.mimeType && !OK_TYPES.includes(a.mimeType)) return setError('Please choose a JPG, PNG or WebP picture.');
      if (a.fileSize && a.fileSize > MAX_BYTES) return setError('That picture is over 5 MB. Try a smaller one.');
      setError(null);
      setPhoto(a.uri);
    } catch {
      setError("Couldn't open your photos. Please try again.");
    }
  };

  const share = async () => {
    if (busy) return;
    setBusy(true);
    const r = await postGift(me.id, note, photo);
    setBusy(false);
    if (!r.ok) return setError(r.error);
    setWriting(false);
    setNote('');
    setPhoto(null);
    toast.show('Shared with the team! 🎁');
  };

  return (
    <Screen>
      <Toast message={toast.msg} />
      <Confetti fireKey={boom} count={80} />
      <Header title="Big reveal 🎄" subtitle="Merry Christmas Eve!" />

      {!shown ? (
        <Card tone="gold" style={{ alignItems: 'center', paddingVertical: 28 }}>
          <Wiggle>
            <T size={80}>🎁</T>
          </Wiggle>
          <T font="display" size={28} center>
            It's time!
          </T>
          <T size={15} center color="#5a4a10">
            Press the button to see every Santa and who they secretly looked after.
          </T>
          <Btn
            label="🎉 REVEAL ALL SANTAS 🎉"
            variant="red"
            onPress={() => {
              setShown(true);
              setBoom((b) => b + 1);
            }}
          />
          {back}
        </Card>
      ) : (
        <>
          {reveal.map((r, i) => (
            <Animated.View key={r.giver} entering={FadeInDown.delay(Math.min(i, 11) * 140).springify()}>
              <Card tone={r.giver === me.name ? 'gold' : 'cream'} style={{ padding: 12 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <View style={{ alignItems: 'center', width: 82 }}>
                    <Character index={r.giverCharacter} size={56} />
                    <T font="bold" size={13} center numberOfLines={1}>
                      {r.giver}
                    </T>
                  </View>
                  <View style={{ flex: 1, alignItems: 'center' }}>
                    <T size={12} color={C.greyText}>
                      was Secret Santa for
                    </T>
                    <T size={26}>🎁➜</T>
                    {r.completed > 0 ? (
                      <T font="bold" size={12}>
                        ⭐ {r.completed} {r.completed === 1 ? 'task' : 'tasks'}
                      </T>
                    ) : null}
                  </View>
                  <View style={{ alignItems: 'center', width: 82 }}>
                    <Character index={r.recipientCharacter} size={56} />
                    <T font="bold" size={13} center numberOfLines={1}>
                      {r.recipient}
                    </T>
                  </View>
                </View>
              </Card>
            </Animated.View>
          ))}

          <Card tone="mint" delay={1500}>
            <T font="display" size={24}>
              Sneakiest Santa 🥷
            </T>
            {topScore === 0 ? (
              <T size={14} color="#2c5a40">
                No confirmed tasks this time. Next year!
              </T>
            ) : (
              ranking
                .filter((r) => r.completed > 0)
                .map((r, i) => (
                  <View key={r.giver} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                    <T size={22}>{i === 0 ? '🏆' : i === 1 ? '🥈' : i === 2 ? '🥉' : '⭐'}</T>
                    <T font="bold" size={16} style={{ flex: 1 }}>
                      {r.giver}
                    </T>
                    <T font="display" size={20}>
                      {r.completed}
                    </T>
                  </View>
                ))
            )}
          </Card>

          <Card tone="cream" delay={1700}>
            <T font="display" size={24}>
              Gift wall 🎁
            </T>
            <T size={14} color={C.greyText}>
              Share what you gave or got, with a photo and a note. Only your team can see this.
            </T>
            <Btn label="Share a gift 📸" variant="gold" onPress={() => { setError(null); setWriting(true); }} />
            {posts.length === 0 ? (
              <T size={14} color={C.greyText}>
                Nothing here yet. Be the first!
              </T>
            ) : null}
            {posts.map((p) => {
              const who = byName(p.memberId);
              return (
                <Animated.View key={p.id} entering={ZoomIn.springify()} style={{ borderWidth: 3, borderColor: C.ink, borderRadius: 18, padding: 10, gap: 8, backgroundColor: '#fff' }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    {who ? <Character index={who.character} size={36} /> : null}
                    <T font="bold" size={15} style={{ flex: 1 }}>
                      {who?.name ?? 'A teammate'}
                    </T>
                    {p.memberId === me.id ? <Btn label="Delete" variant="white" small onPress={() => setDeleting(p)} /> : null}
                  </View>
                  {p.imageUrl ? (
                    <Image source={{ uri: p.imageUrl }} style={{ width: '100%', aspectRatio: 1, borderRadius: 14, borderWidth: 3, borderColor: C.ink }} resizeMode="cover" accessibilityLabel="Shared gift photo" />
                  ) : null}
                  {p.note ? <T size={15}>{p.note}</T> : null}
                </Animated.View>
              );
            })}
          </Card>
          {back}
        </>
      )}

      <Sheet visible={writing} onClose={() => !busy && setWriting(false)}>
        <T font="display" size={26} center>
          Share a gift 🎁
        </T>
        <Field label="Your note (optional)" value={note} maxLength={300} multiline onChangeText={setNote} placeholder="I got a lovely… from my Santa!" />
        {photo ? (
          <View style={{ alignItems: 'center', gap: 8 }}>
            <Image source={{ uri: photo }} style={{ width: 160, height: 160, borderRadius: 18, borderWidth: 3, borderColor: C.ink }} accessibilityLabel="Selected photo preview" />
            <Btn label="Remove photo" small variant="white" onPress={() => setPhoto(null)} />
          </View>
        ) : (
          <Btn label="📷 Choose a photo" variant="white" onPress={pick} />
        )}
        <T size={12} color={C.greyText}>
          JPG, PNG or WebP, up to 5 MB. You can share up to 5 posts.
        </T>
        {error ? (
          <T font="bold" size={14} color={C.redDark} center>
            {error}
          </T>
        ) : null}
        <Btn label={busy ? 'Sharing…' : 'Share with the team'} disabled={busy} onPress={share} />
        <Btn label="Cancel" variant="white" small onPress={() => setWriting(false)} disabled={busy} />
      </Sheet>

      <Confirm
        visible={!!deleting}
        title="Delete this post? 🗑️"
        body="It will disappear for everyone."
        yes="Yes, delete it"
        onYes={async () => {
          const p = deleting;
          setDeleting(null);
          if (p) {
            const r = await deletePost(p.id);
            toast.show(r.ok ? 'Post deleted' : r.error);
          }
        }}
        onClose={() => setDeleting(null)}
      />
    </Screen>
  );
}
