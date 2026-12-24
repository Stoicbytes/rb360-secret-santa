import { router } from 'expo-router';
import React, { useState } from 'react';
import { View } from 'react-native';
import { Character } from '@/components/Character';
import { Floaty } from '@/components/Effects';
import { Header } from '@/components/Header';
import { Btn, Card, Confirm, Field, Pill, ProgressBar, Screen, Sheet, T, Toast, useToast } from '@/components/ui';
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
const MIN_TASKS = 3; // every Santa is expected to give at least this many

export default function Missions() {
  const { me, members, drawn, missions, leaderboard, leaderboardVisible, teamProgress, revealOpen, giveMission, completeMission, cancelMission, requestChange, changeMission } = useStore();
  const [writing, setWriting] = useState(false);
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [askDone, setAskDone] = useState<Mission | null>(null);
  const [replacing, setReplacing] = useState<Mission | null>(null);
  const [askChange, setAskChange] = useState<Mission | null>(null);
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
  const SHOWN = ['assigned', 'change_requested', 'completed'];
  const shown = (role: 'santa' | 'receiver') => missions.filter((m) => m.role === role && SHOWN.includes(m.status));
  const fromMySanta = shown('receiver');
  const given = shown('santa');
  const changedCount = missions.filter((m) => m.role === 'santa' && m.status === 'changed').length;
  const completedCount = given.filter((m) => m.status === 'completed').length;
  const doneByMe = fromMySanta.filter((x) => x.status === 'completed').length;
  const changesAsked = missions.filter((x) => x.role === 'receiver' && x.status === 'changed').length;
  const myScore = Math.max(doneByMe - changesAsked, 0);
  const givenTotal = given.length + changedCount;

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
    if (t.length > 500) return setError('Keep it under 500 characters.');
    setBusy(true);
    const r = replacing ? await changeMission(replacing.id, t) : await giveMission(t);
    setBusy(false);
    if (!r.ok) return setError(r.error);
    setWriting(false);
    setReplacing(null);
    setText('');
    toast.show(replacing ? 'New task sent! 🔄' : 'Task sent! 🤫');
  };

  return (
    <Screen>
      <Toast message={toast.msg} />
      <Header title="Secret missions" subtitle="Fun tasks until the big reveal 🎯" />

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
              Give your person tasks, as many as you like (at least {MIN_TASKS}). Tick each one off when they have done it. Stay sneaky, never say it was you!
            </T>
          </View>
        </View>
        <Pill label={`${Math.min(givenTotal, MIN_TASKS)} of ${MIN_TASKS} required tasks given`} tone={givenTotal >= MIN_TASKS ? 'green' : 'gold'} />
        <T size={13} color="#2c5a40">
          ✅ Your person has completed {completedCount} · 🔄 {changedCount} replaced
        </T>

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
            <Pill
              label={m.status === 'completed' ? 'Completed 🌟' : m.status === 'change_requested' ? 'They asked for a change 🔄' : 'Waiting for them to do it ⏳'}
              tone={m.status === 'completed' ? 'green' : m.status === 'change_requested' ? 'red' : 'sky'}
            />
            {m.status === 'change_requested' ? (
              <View style={{ gap: 8 }}>
                <Btn label="Give a new task 🔄" variant="gold" small disabled={busy} onPress={() => { setError(null); setText(''); setReplacing(m); setWriting(true); }} />
                <Btn label="They did it anyway ✅" variant="green" small disabled={busy} onPress={() => setAskDone(m)} />
              </View>
            ) : null}
            {m.status === 'assigned' ? (
              <View style={{ flexDirection: 'row', gap: 10 }}>
                <Btn label="They did it! ✅" variant="green" small style={{ flex: 1 }} disabled={busy} onPress={() => setAskDone(m)} />
                <Btn label="Take back" variant="white" small style={{ flex: 1 }} disabled={busy} onPress={() => run(() => cancelMission(m.id), 'Task taken back')} />
              </View>
            ) : null}
          </View>
        ))}

        {!revealOpen ? (
          <Btn
            label="Give a task 🎯"
            variant="gold"
            disabled={busy}
            onPress={() => { setError(null); setText(''); setReplacing(null); setWriting(true); }}
          />
        ) : null}
        <T size={12} color="#2c5a40">
          Points go to the person who does the tasks, so your Santa's tasks decide your score. Everyone's progress is on the leaderboard below.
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

        <T size={13} color={C.greyText}>
          ✅ Completed {doneByMe} · 🔄 Changes asked {changesAsked} (−{changesAsked}) · ⭐ Score {myScore}
        </T>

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
            <Pill
              label={m.status === 'completed' ? 'Completed 🌟' : m.status === 'change_requested' ? 'Change requested ⏳' : 'New task! Go do it 👀'}
              tone={m.status === 'completed' ? 'green' : m.status === 'change_requested' ? 'sky' : 'gold'}
            />
            {m.status === 'assigned' ? (
              <Btn label="Ask for a different task 🔄" variant="white" small disabled={busy} onPress={() => setAskChange(m)} />
            ) : null}
          </View>
        ))}
        <T size={12} color={C.greyText}>
          Once you have done a task, your Santa marks it completed. If you really can't do one, you can ask for a change, but it costs you 1 point.
        </T>
      </Card>

      {leaderboardVisible ? (
      <Card tone="sky" delay={160}>
        <T font="display" size={22}>
          Leaderboard 🏆
        </T>
        <T size={13} color="#2f4a5e">
          Ranked by tasks completed. Score = tasks completed − tasks you asked to change. Updates live.
        </T>
        {teamProgress && teamProgress.assigned > 0 ? (
          <View style={{ gap: 4 }}>
            <ProgressBar value={teamProgress.completed} max={teamProgress.assigned} color={C.mint} />
            <T font="bold" size={13} color="#2f4a5e">
              Team: {teamProgress.completed} of {teamProgress.assigned} tasks completed 🎉
            </T>
          </View>
        ) : null}
        {leaderboard.map((r) => (
          <View
            key={r.name}
            style={{
              gap: 8,
              paddingVertical: 8,
              paddingHorizontal: 10,
              borderRadius: 16,
              borderWidth: 3,
              borderColor: r.name === me.name ? C.ink : 'transparent',
              backgroundColor: r.name === me.name ? '#fff7d6' : 'transparent',
            }}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <T size={22} style={{ width: 34 }} center>
                {r.place === 1 ? '🥇' : r.place === 2 ? '🥈' : r.place === 3 ? '🥉' : `${r.place}`}
              </T>
              <Character index={r.character} photo={members.find((x) => x.name === r.name)?.photoUrl} size={34} />
              <T font="bold" size={16} style={{ flex: 1 }} numberOfLines={1}>
                {r.name}
                {r.name === me.name ? ' (you)' : ''}
              </T>
              <T font="display" size={24}>
                {r.score}
              </T>
            </View>
            <ProgressBar value={Math.min(r.completed, MIN_TASKS)} max={MIN_TASKS} color={r.completed >= MIN_TASKS ? C.mint : C.gold} />
            <T font="bold" size={13} color="#2f4a5e">
              {r.completed >= MIN_TASKS ? `${r.completed} tasks completed` : `${r.completed} of ${MIN_TASKS} tasks completed`}
            </T>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              {r.changes > 0 ? <Pill label={`${r.changes} changed`} tone="red" /> : null}
              {me.role === 'admin' && r.given !== null ? <Pill label={`${r.given} assigned (admin only)`} tone="sky" /> : null}
            </View>
          </View>
        ))}
      </Card>
      ) : (
        <Card tone="sky" delay={160} style={{ alignItems: 'center' }}>
          <T size={40}>🙈</T>
          <T font="display" size={22} center>
            Leaderboard is hidden
          </T>
          <T size={13} center color="#2f4a5e">
            The scores are a secret for now. Keep doing your tasks!
          </T>
        </Card>
      )}

      <Sheet visible={writing} onClose={() => { if (!busy) { setWriting(false); setReplacing(null); } }}>
        <T font="display" size={26} center>
          {replacing ? 'A new task for your person 🔄' : 'Task for your person 🎯'}
        </T>
        <T size={14} center color="#3d5446">
          {replacing ? `Replacing "${replacing.body}". Your person asked for a change, so keep it doable.` : 'Anything fun and kind. They will not know it is from you.'}
        </T>
        <Field label="The task" value={text} maxLength={500} multiline onChangeText={(v) => { setText(v); setError(null); }} placeholder="e.g. Sing me a Christmas song 🎤" error={error} />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {IDEAS.map((i) => (
            <Btn key={i} label={i} small variant="white" onPress={() => { setText(i); setError(null); }} />
          ))}
        </View>
        <Btn label={busy ? 'Sending…' : 'Send it! 🚀'} disabled={busy} onPress={send} />
        <Btn label="Cancel" variant="white" small onPress={() => { setWriting(false); setReplacing(null); }} disabled={busy} />
      </Sheet>

      <Confirm
        visible={!!askChange}
        title="Ask for a different task? 🔄"
        body={askChange ? `"${askChange.body}"\nYour Santa will give you a new one, but you lose 1 point for it. Only ask if you really can't do this one.` : ''}
        yes="Yes, ask for a change"
        yesVariant="gold"
        onYes={() => {
          const m = askChange;
          setAskChange(null);
          if (m) run(() => requestChange(m.id), 'Asked! Your Santa will send a new one.');
        }}
        onClose={() => setAskChange(null)}
      />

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
