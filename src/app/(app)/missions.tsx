import { router } from 'expo-router';
import React, { useState } from 'react';
import { View } from 'react-native';
import { Character } from '@/components/Character';
import { Floaty } from '@/components/Effects';
import { Header } from '@/components/Header';
import { Btn, Card, Confirm, Field, Pill, Screen, Sheet, T, Toast, useToast } from '@/components/ui';
import { Mission, useStore } from '@/data/store';
import { C } from '@/theme';

const IDEAS = [
  'Sing me a song 🎤',
  'Tell me a joke 😄',
  'Draw me a doodle ✏️',
  'Bring me a snack 🍫',
  'Give me a compliment 💬',
  'Do a silly dance 💃',
  'Wear something red today ❤️',
  'Send me a Christmas riddle 🎄',
];
const MAX_TASKS = 3;

export default function Missions() {
  const { me, members, drawn, missions, leaderboard, revealOpen, giveMission, completeMission, cancelMission } = useStore();
  const [writing, setWriting] = useState(false);
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [askDone, setAskDone] = useState<Mission | null>(null);
  const toast = useToast();
  if (!me) return null;

  if (!drawn) {
    return (
      <Screen>
        <Header title="Secret missions" subtitle="Opens after the draw 🔒" />
        <Card tone="sky" style={{ alignItems: 'center' }}>
          <T size={54}>🎯</T>
          <T font="display" size={24} center>
            Missions are coming!
          </T>
          <T size={16} center color="#2f4a5e">
            Once everyone has their Secret Santa person, the fun begins: give 3 little tasks to your person, and watch for the ones your own Santa sends you.
          </T>
        </Card>
      </Screen>
    );
  }

  // Taken-back tasks and tasks from the old flow that were never finished are not shown.
  const shown = (role: 'santa' | 'receiver') => missions.filter((m) => m.role === role && (m.status === 'assigned' || m.status === 'completed'));
  const fromMySanta = shown('receiver');
  const given = shown('santa');
  const left = MAX_TASKS - given.length;

  const run = async (fn: () => Promise<{ ok: boolean; error?: string }>, okMsg: string) => {
    if (busy) return;
    setBusy(true);
    const r = await fn();
    setBusy(false);
    toast.show(r.ok ? okMsg : (r as { error: string }).error);
  };

  const send = async () => {
    if (busy) return;
    const t = text.trim();
    if (!t) return setError('Type the task first.');
    if (t.length > 140) return setError('Keep it under 140 characters.');
    setBusy(true);
    const r = await giveMission(t);
    setBusy(false);
    if (!r.ok) return setError(r.error);
    setWriting(false);
    setText('');
    toast.show('Task sent! 🤫');
  };

  return (
    <Screen>
      <Toast message={toast.msg} />
      <Header title="Secret missions" subtitle="Fun tasks before Christmas 🎯" />

      {revealOpen ? (
        <Card tone="gold" delay={0}>
          <T font="bold" size={15} center>
            🎄 The big reveal is open, so no new tasks. You can still mark finished ones as completed!
          </T>
          <Btn label="See the big reveal" variant="green" small onPress={() => router.push('/christmas')} />
        </Card>
      ) : null}

      <Card tone="mint" delay={40}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Floaty amount={5} tilt={6}>
            <T size={40}>🎅</T>
          </Floaty>
          <View style={{ flex: 1 }}>
            <T font="display" size={22}>
              Tasks I give
            </T>
            <T size={13} color="#2c5a40">
              Give your person up to {MAX_TASKS} tasks. Tick each one off when they have done it. Stay sneaky, never say it was you!
            </T>
          </View>
        </View>
        <Pill label={`${given.length} of ${MAX_TASKS} given`} tone={left === 0 ? 'green' : 'gold'} />

        {given.length === 0 ? (
          <T size={15} color="#2c5a40">
            No tasks yet. Think of something fun and kind!
          </T>
        ) : null}
        {given.map((m) => (
          <View key={m.id} style={{ borderWidth: 3, borderColor: C.ink, borderRadius: 18, padding: 12, gap: 8, backgroundColor: '#fff' }}>
            <T font="bold" size={16}>
              {m.body}
            </T>
            <Pill label={m.status === 'completed' ? 'Completed 🌟' : 'Waiting for them to do it ⏳'} tone={m.status === 'completed' ? 'green' : 'sky'} />
            {m.status === 'assigned' ? (
              <View style={{ flexDirection: 'row', gap: 10 }}>
                <Btn label="They did it! ✅" variant="green" small style={{ flex: 1 }} disabled={busy} onPress={() => setAskDone(m)} />
                <Btn label="Take back" variant="white" small style={{ flex: 1 }} disabled={busy} onPress={() => run(() => cancelMission(m.id), 'Task taken back')} />
              </View>
            ) : null}
          </View>
        ))}

        {left > 0 && !revealOpen ? (
          <Btn
            label={`Give a task 🎯 (${left} left)`}
            variant="gold"
            disabled={busy}
            onPress={() => { setError(null); setText(''); setWriting(true); }}
          />
        ) : null}
        <T size={12} color="#2c5a40">
          Only tasks you mark completed count for points. Scores are secret, but the leaderboard below shows who was ahead at midnight.
        </T>
      </Card>

      <Card tone="cream" delay={100}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Floaty amount={5} tilt={6}>
            <T size={40}>🥷</T>
          </Floaty>
          <View style={{ flex: 1 }}>
            <T font="display" size={22}>
              Tasks from my Santa
            </T>
            <T size={13} color={C.greyText}>
              Your Secret Santa sends you tasks. You never find out who it is!
            </T>
          </View>
        </View>

        {fromMySanta.length === 0 ? (
          <T size={15} color={C.greyText}>
            Nothing yet. Your Santa will send you something fun soon 👀
          </T>
        ) : null}
        {fromMySanta.map((m) => (
          <View key={m.id} style={{ borderWidth: 3, borderColor: C.ink, borderRadius: 18, padding: 12, gap: 8, backgroundColor: '#fff' }}>
            <T font="bold" size={16}>
              {m.body}
            </T>
            <Pill label={m.status === 'completed' ? 'Completed 🌟' : 'New task! Go do it 👀'} tone={m.status === 'completed' ? 'green' : 'gold'} />
          </View>
        ))}
        <T size={12} color={C.greyText}>
          Once you have done a task, your Santa marks it completed.
        </T>
      </Card>

      <Card tone="sky" delay={160}>
        <T font="display" size={22}>
          Leaderboard 🏆
        </T>
        <T size={13} color="#2f4a5e">
          Santas who finish more confirmed tasks climb higher. It updates once a day, at midnight, and the scores themselves stay secret!
        </T>
        {leaderboard.map((r) => (
          <View
            key={r.name}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 10,
              paddingVertical: 6,
              paddingHorizontal: 10,
              borderRadius: 16,
              borderWidth: 3,
              borderColor: r.name === me.name ? C.ink : 'transparent',
              backgroundColor: r.name === me.name ? '#fff7d6' : 'transparent',
            }}
          >
            <T size={22} style={{ width: 34 }} center>
              {r.place === 1 ? '🥇' : r.place === 2 ? '🥈' : r.place === 3 ? '🥉' : `${r.place}`}
            </T>
            <Character index={r.character} photo={members.find((x) => x.name === r.name)?.photoUrl} size={34} />
            <T font="bold" size={16} style={{ flex: 1 }} numberOfLines={1}>
              {r.name}
              {r.name === me.name ? ' (you)' : ''}
            </T>
          </View>
        ))}
      </Card>

      <Sheet visible={writing} onClose={() => !busy && setWriting(false)}>
        <T font="display" size={26} center>
          Task for your person 🎯
        </T>
        <T size={14} center color="#3d5446">
          Anything fun and kind. They will not know it is from you.
        </T>
        <Field label="The task" value={text} maxLength={140} multiline onChangeText={(v) => { setText(v); setError(null); }} placeholder="e.g. Sing me a Christmas song 🎤" error={error} />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {IDEAS.map((i) => (
            <Btn key={i} label={i} small variant="white" onPress={() => { setText(i); setError(null); }} />
          ))}
        </View>
        <Btn label={busy ? 'Sending…' : 'Send it! 🚀'} disabled={busy} onPress={send} />
        <Btn label="Cancel" variant="white" small onPress={() => setWriting(false)} disabled={busy} />
      </Sheet>

      <Confirm
        visible={!!askDone}
        title="Did they really do it? 🎉"
        body={askDone ? `"${askDone.body}"\nMark it completed only if your person really did it. It counts as a point for you.` : ''}
        yes="Yes, completed!"
        yesVariant="green"
        onYes={() => {
          const m = askDone;
          setAskDone(null);
          if (m) run(() => completeMission(m.id), 'Completed! 🌟');
        }}
        onClose={() => setAskDone(null)}
      />
    </Screen>
  );
}
