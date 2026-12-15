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

const SANTA_STATE: Record<string, { label: string; tone: 'green' | 'grey' | 'gold' | 'red' | 'sky' }> = {
  requested: { label: 'Waiting for a task ⏳', tone: 'grey' },
  assigned: { label: 'New task! 👀', tone: 'gold' },
  accepted: { label: 'Accepted ✅', tone: 'sky' },
  rejected: { label: 'You passed 🙅', tone: 'grey' },
  done: { label: 'Waiting to be confirmed ⏳', tone: 'sky' },
  completed: { label: 'Completed 🌟', tone: 'green' },
  cancelled: { label: 'Cancelled', tone: 'grey' },
};
const RECEIVER_STATE: Record<string, { label: string; tone: 'green' | 'grey' | 'gold' | 'red' | 'sky' }> = {
  requested: { label: 'Your Santa wants a task! 🎅', tone: 'gold' },
  assigned: { label: 'Waiting for your Santa ⏳', tone: 'sky' },
  accepted: { label: 'Santa accepted 🤫', tone: 'sky' },
  rejected: { label: 'Santa passed 😅', tone: 'grey' },
  done: { label: 'Santa says it is done! 🎉', tone: 'gold' },
  completed: { label: 'Completed 🌟', tone: 'green' },
  cancelled: { label: 'Cancelled', tone: 'grey' },
};
const OPEN = ['requested', 'assigned', 'accepted', 'done'];

export default function Missions() {
  const { me, drawn, missions, leaderboard, revealOpen, requestMission, assignMission, respondMission, finishMission, confirmMission, cancelMission } = useStore();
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
            Once everyone has their Secret Santa person, the fun begins: set little tasks for your own Santa, and do secret tasks for your person.
          </T>
        </Card>
      </Screen>
    );
  }

  const mine = missions.filter((m) => m.role === 'receiver');
  const santa = missions.filter((m) => m.role === 'santa');
  const receiverOpen = mine.some((m) => OPEN.includes(m.status));
  const santaOpen = santa.some((m) => OPEN.includes(m.status));
  const waitingForMe = mine.find((m) => m.status === 'requested');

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
    const r = await assignMission(t);
    setBusy(false);
    if (!r.ok) return setError(r.error);
    setWriting(false);
    setText('');
    toast.show('Task sent to your Santa! 🤫');
  };

  return (
    <Screen>
      <Toast message={toast.msg} />
      <Header title="Secret missions" subtitle="Fun tasks before Christmas 🎯" />

      {revealOpen ? (
        <Card tone="gold" delay={0}>
          <T font="bold" size={15} center>
            🎄 The big reveal is open, so no new missions. You can still finish and confirm open ones!
          </T>
          <Btn label="See the big reveal" variant="green" small onPress={() => router.push('/christmas')} />
        </Card>
      ) : null}

      <Card tone="cream" delay={40}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Floaty amount={5} tilt={6}>
            <T size={40}>🎅</T>
          </Floaty>
          <View style={{ flex: 1 }}>
            <T font="display" size={22}>
              Tasks for my Santa
            </T>
            <T size={13} color={C.greyText}>
              You pick the task. You never find out who does it!
            </T>
          </View>
        </View>

        {waitingForMe ? (
          <Card tone="gold" style={{ padding: 12 }}>
            <T font="bold" size={15}>
              👀 Your Santa asked you for a task!
            </T>
            <Btn label="Write one now" small onPress={() => { setError(null); setText(''); setWriting(true); }} />
          </Card>
        ) : null}

        {mine.length === 0 ? (
          <T size={15} color={C.greyText}>
            No tasks yet. Set one and see who surprises you!
          </T>
        ) : null}
        {mine.map((m) => {
          const s = RECEIVER_STATE[m.status];
          return (
            <View key={m.id} style={{ borderWidth: 3, borderColor: C.ink, borderRadius: 18, padding: 12, gap: 8, backgroundColor: '#fff' }}>
              <T font="bold" size={16}>
                {m.body ?? 'Waiting for you to write a task…'}
              </T>
              <Pill label={s.label} tone={s.tone} />
              {m.status === 'done' ? (
                <Btn label="Yes, it happened! ✅" variant="green" small disabled={busy} onPress={() => setAskDone(m)} />
              ) : null}
              {m.status === 'assigned' ? (
                <Btn label="Take it back" variant="white" small disabled={busy} onPress={() => run(() => cancelMission(m.id), 'Task taken back')} />
              ) : null}
            </View>
          );
        })}

        {!receiverOpen && !revealOpen ? (
          <Btn label="Set a task for my Santa 🎯" onPress={() => { setError(null); setText(''); setWriting(true); }} />
        ) : null}
      </Card>

      <Card tone="mint" delay={100}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Floaty amount={5} tilt={6}>
            <T size={40}>🥷</T>
          </Floaty>
          <View style={{ flex: 1 }}>
            <T font="display" size={22}>
              My secret missions
            </T>
            <T size={13} color="#2c5a40">
              Tasks from your person. Stay sneaky, never say it was you!
            </T>
          </View>
        </View>

        {santa.length === 0 ? (
          <T size={15} color="#2c5a40">
            Nothing yet. Ask your person for a task when you feel like a challenge.
          </T>
        ) : null}
        {santa.map((m) => {
          const s = SANTA_STATE[m.status];
          return (
            <View key={m.id} style={{ borderWidth: 3, borderColor: C.ink, borderRadius: 18, padding: 12, gap: 8, backgroundColor: '#fff' }}>
              <T font="bold" size={16}>
                {m.body ?? 'You asked for a task. Waiting for them to write one…'}
              </T>
              <Pill label={s.label} tone={s.tone} />
              {m.status === 'assigned' ? (
                <View style={{ flexDirection: 'row', gap: 10 }}>
                  <Btn label="Accept 💪" variant="green" small style={{ flex: 1 }} disabled={busy} onPress={() => run(() => respondMission(m.id, true), "Accepted! Don't get caught 🤫")} />
                  <Btn label="Pass 🙅" variant="white" small style={{ flex: 1 }} disabled={busy} onPress={() => run(() => respondMission(m.id, false), 'No problem, passed.')} />
                </View>
              ) : null}
              {m.status === 'accepted' ? (
                <Btn label="I did it! 🤫" variant="gold" small disabled={busy} onPress={() => run(() => finishMission(m.id), 'Nice! Now wait for them to confirm.')} />
              ) : null}
              {m.status === 'requested' ? (
                <Btn label="Cancel request" variant="white" small disabled={busy} onPress={() => run(() => cancelMission(m.id), 'Request cancelled')} />
              ) : null}
            </View>
          );
        })}

        {!santaOpen && !revealOpen ? (
          <Btn label="Ask my person for a task 🙋" variant="gold" disabled={busy} onPress={() => run(requestMission, 'Asked! They will write one soon.')} />
        ) : null}
        <T size={12} color="#2c5a40">
          Only tasks your person confirms count for points. Scores are secret, but the leaderboard below shows who was ahead at midnight.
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
            <Character index={r.character} size={34} />
            <T font="bold" size={16} style={{ flex: 1 }} numberOfLines={1}>
              {r.name}
              {r.name === me.name ? ' (you)' : ''}
            </T>
          </View>
        ))}
      </Card>

      <Sheet visible={writing} onClose={() => !busy && setWriting(false)}>
        <T font="display" size={26} center>
          Task for your Santa 🎯
        </T>
        <T size={14} center color="#3d5446">
          Anything fun and kind. Your Santa can say no, so keep it friendly.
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
        title="Did it really happen? 🎉"
        body={askDone ? `"${askDone.body}"\nConfirm only if your Santa really did it. It counts as a point for them.` : ''}
        yes="Yes, confirm!"
        yesVariant="green"
        onYes={() => {
          const m = askDone;
          setAskDone(null);
          if (m) run(() => confirmMission(m.id), 'Confirmed! 🌟');
        }}
        onClose={() => setAskDone(null)}
      />
    </Screen>
  );
}
