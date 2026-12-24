import * as Clipboard from 'expo-clipboard';
import { Redirect } from 'expo-router';
import React, { useState } from 'react';
import * as ImagePicker from 'expo-image-picker';
import { View } from 'react-native';
import { Character } from '@/components/Character';
import { Header } from '@/components/Header';
import { Btn, Card, Confirm, Field, Pill, ProgressBar, Screen, Sheet, T, Toast, useToast } from '@/components/ui';
import { AdminRow, DraftPair, PeekPair, PeekTask, useStore } from '@/data/store';
import { C } from '@/theme';

const ACCOUNT = {
  joined: ['Joined', 'green'],
  invited: ['Invited', 'sky'],
  expired: ['Link expired', 'red'],
  not_invited: ['Not invited', 'grey'],
} as const;

const TASK_STATUS: Record<string, [string, 'green' | 'grey' | 'gold' | 'red' | 'sky']> = {
  assigned: ['Waiting for them to do it', 'sky'],
  change_requested: ['Change requested', 'red'],
  completed: ['Completed', 'green'],
  changed: ['Replaced', 'grey'],
  cancelled: ['Taken back', 'grey'],
};

export default function Admin() {
  const s = useStore();
  const { me, admin: rows, drawn } = s;
  const [showScores, setShowScores] = useState(false);
  const [newName, setNewName] = useState('');
  const [addError, setAddError] = useState<string | null>(null);
  const [link, setLink] = useState<{ name: string; url: string; fresh: boolean } | null>(null);
  const [removing, setRemoving] = useState<AdminRow | null>(null);
  const [resetting, setResetting] = useState<AdminRow | null>(null);
  const [renaming, setRenaming] = useState<{ m: AdminRow; name: string } | null>(null);
  const [askDraw, setAskDraw] = useState(false);
  const [draftPairs, setDraftPairs] = useState<DraftPair[] | null>(null);
  const [shuffling, setShuffling] = useState(false);
  const [tab, setTab] = useState<'overview' | 'people' | 'tasks' | 'controls'>('overview');
  const [pairs, setPairs] = useState<PeekPair[] | null>(null);
  const [taskList, setTaskList] = useState<PeekTask[] | null>(null);
  const [roleChange, setRoleChange] = useState<{ m: AdminRow; make: boolean } | null>(null);
  const [askAll, setAskAll] = useState(false);
  const [askRestart, setAskRestart] = useState(false);
  const [allMsg, setAllMsg] = useState<string | null>(null);
  const [askReveal, setAskReveal] = useState(false);
  const [reset, setReset] = useState(false);
  const [resetText, setResetText] = useState('');
  const [resetError, setResetError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const photoOf = (id: string) => s.members.find((x) => x.id === id);

  if (!me) return null;
  if (me.role !== 'admin') return <Redirect href="/home" />;

  const total = rows.length;
  const joined = rows.filter((m) => m.account === 'joined').length;
  const wishlistsDone = rows.filter((m) => m.giftCount === 3).length;
  const readyCount = rows.filter((m) => m.ready).length;
  const allReady = total >= 3 && readyCount === total;

  const shuffle = async () => {
    if (shuffling) return;
    setShuffling(true);
    const r = await s.previewDraw();
    setShuffling(false);
    if (!r.ok) return toast.show(r.error);
    setDraftPairs(r.pairs);
  };
  const closeDraw = () => {
    if (draftPairs) s.discardDraft();
    setDraftPairs(null);
    setAskDraw(false);
  };
  const startEvent = async () => {
    if (shuffling) return;
    setShuffling(true);
    const r = await s.runDraw();
    setShuffling(false);
    setDraftPairs(null);
    setAskDraw(false);
    toast.show(r.ok ? 'The event has started! 🎉' : r.error);
  };
  const photoByName = (name: string) => s.members.find((x) => x.name === name)?.photoUrl;
  const dash = s.dash;
  const totals = Object.values(dash).reduce(
    (t, x) => ({ completed: t.completed + x.completed, assigned: t.assigned + x.assigned, waiting: t.waiting + x.waitingChanges, changed: t.changed + x.changes }),
    { completed: 0, assigned: 0, waiting: 0, changed: 0 },
  );
  const names = (list: AdminRow[]) => list.map((x) => x.name).join(', ');
  const attention: string[] = [];
  const notJoined = rows.filter((m) => m.account !== 'joined');
  if (notJoined.length) attention.push(`${notJoined.length} not joined yet: ${names(notJoined)}`);
  if (!drawn) {
    const notReady = rows.filter((m) => m.account === 'joined' && !m.ready);
    if (notReady.length) attention.push(`${notReady.length} not ready: ${names(notReady)}`);
  } else {
    const few = rows.filter((m) => (dash[m.id]?.santaGiven ?? 0) < 3);
    if (few.length) attention.push(`${few.length} Santa${few.length === 1 ? ' has' : 's have'} given fewer than 3 tasks: ${names(few)}`);
    const waiting = rows.filter((m) => (dash[m.id]?.waitingChanges ?? 0) > 0);
    if (waiting.length) attention.push(`${waiting.length} change request${waiting.length === 1 ? '' : 's'} waiting on a Santa (for ${names(waiting)})`);
  }
  const peekPairs = async () => {
    setBusy(true);
    const r = await s.peekPairs();
    setBusy(false);
    if (!r.ok) return toast.show(r.error);
    setPairs(r.pairs);
  };
  const peekTasks = async () => {
    setBusy(true);
    const r = await s.peekTasks();
    setBusy(false);
    if (!r.ok) return toast.show(r.error);
    setTaskList(r.tasks);
  };
  const changeRole = async () => {
    const c = roleChange;
    setRoleChange(null);
    if (!c) return;
    const r = await s.setAdminRole(c.m.id, c.make);
    toast.show(r.ok ? (c.make ? `${c.m.name} is now an admin 👑` : `${c.m.name} is no longer an admin`) : r.error);
  };

  const pickPhoto = async (m: AdminRow) => {
    if (busy) return;
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.8, allowsEditing: true, aspect: [1, 1] });
    if (res.canceled || !res.assets[0]) return;
    setBusy(true);
    const r = await s.setMemberPhoto(m.id, res.assets[0].uri, photoOf(m.id)?.photoPath ?? null);
    setBusy(false);
    toast.show(r.ok ? `${m.name}'s photo is set 📸` : r.error);
  };
  const removePhoto = async (m: AdminRow) => {
    if (busy) return;
    setBusy(true);
    const r = await s.setMemberPhoto(m.id, null, photoOf(m.id)?.photoPath ?? null);
    setBusy(false);
    toast.show(r.ok ? `${m.name}'s photo removed` : r.error);
  };

  const add = async () => {
    if (busy) return;
    setBusy(true);
    const r = await s.addMember(newName);
    setBusy(false);
    if (!r.ok) return setAddError(r.error);
    setAddError(null);
    setNewName('');
    toast.show('Added to the team! 🎉');
  };

  const copy = async (url: string) => {
    try {
      await Clipboard.setStringAsync(url);
      toast.show('Invite link copied 📋');
    } catch {
      /* the sheet shows the link to copy by hand */
    }
  };

  /** One WhatsApp message with a fresh link for everyone who has not joined yet. */
  const inviteAll = async () => {
    setAskAll(false);
    if (busy) return;
    setBusy(true);
    const lines: string[] = [];
    for (const m of rows.filter((x) => x.account !== 'joined')) {
      const r = await s.createInvite(m.id);
      if (!r.ok) {
        setBusy(false);
        return toast.show(r.error);
      }
      lines.push(`*${m.name}*: ${r.url}`);
    }
    setBusy(false);
    if (!lines.length) return toast.show('Everyone has already joined 🎉');
    const msg = [
      '🎅 *RB360 Secret Santa is on!* 🎄',
      '',
      'Tap YOUR OWN name below to join, set a password, add your 3 wishlist gifts and tap "I\'m Ready!" 🎁',
      "Please only open your own link, and don't share it. Links work for 7 days.",
      '',
      ...lines,
    ].join('\n');
    setAllMsg(msg);
    try {
      await Clipboard.setStringAsync(msg);
      toast.show('Message copied 📋 Paste it in WhatsApp');
    } catch {
      toast.show('Select the text and copy it');
    }
  };

  const invite = async (m: AdminRow) => {
    const r = await s.createInvite(m.id);
    if (!r.ok) return toast.show(r.error);
    setLink({ name: m.name, url: r.url, fresh: true });
    copy(r.url);
  };

  return (
    <Screen>
      <Toast message={toast.msg} />
      <Header title="Admin" subtitle="Event control room 🛠️" />

      <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
        {([['overview', 'Overview 📊'], ['people', 'People 👥'], ['tasks', 'Tasks 🎯'], ['controls', 'Controls 🛠️']] as const).map(([k, label]) => (
          <Btn key={k} label={label} small variant={tab === k ? 'gold' : 'white'} onPress={() => setTab(k)} />
        ))}
      </View>

      {tab === 'overview' ? (
        <>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
            {[
              { label: 'JOINED', value: `${joined}/${total}`, bar: joined },
              { label: 'WISHLISTS', value: `${wishlistsDone}/${total}`, bar: wishlistsDone },
              { label: 'READY', value: `${readyCount}/${total}`, bar: readyCount },
            ].map((x, i) => (
              <Card key={x.label} style={{ flexGrow: 1, flexBasis: 150 }} delay={i * 60}>
                <T font="bold" size={13} color={C.greyText}>
                  {x.label}
                </T>
                <T font="display" size={30}>
                  {x.value}
                </T>
                <ProgressBar value={x.bar} max={total} />
              </Card>
            ))}
          </View>

          <Card tone={drawn ? 'mint' : 'gold'} delay={120}>
            <T font="display" size={22}>
              {drawn ? 'The event has started 🎉' : 'Event not started yet'}
            </T>
            <T size={14} color="#3d5446">
              {drawn
                ? "Everyone can see their person and can start missions. The pairs and tasks are hidden here. You can peek in the Tasks tab if you need to."
                : allReady
                  ? "Everyone is ready! Start the event when you're happy. Everyone then sees their person."
                  : `${total - readyCount} ${total - readyCount === 1 ? 'person still needs' : 'people still need'} to ready up before you can start.`}
            </T>
            {!drawn ? <Btn label="Start the event 🚀" variant="red" disabled={!allReady} onPress={() => setAskDraw(true)} /> : null}
            {drawn ? <Btn label="Restart & reassign the Santas 🔄" variant="gold" onPress={() => setAskRestart(true)} /> : null}
          </Card>


          {drawn ? (
            <Card tone="sky" delay={130}>
              <T font="display" size={22}>
                Tasks so far 🎯
              </T>
              <ProgressBar value={totals.completed} max={Math.max(totals.assigned, 1)} />
              <T font="bold" size={15}>
                {totals.completed} of {totals.assigned} tasks completed
              </T>
              <T size={13} color="#2f4a5e">
                🔄 {totals.waiting} change {totals.waiting === 1 ? 'request' : 'requests'} waiting · ↩️ {totals.changed} replaced
              </T>
            </Card>
          ) : null}

          <Card tone={attention.length ? 'gold' : 'mint'} delay={135}>
            <T font="display" size={22}>
              Needs attention {attention.length ? '👀' : '✅'}
            </T>
            {attention.length === 0 ? (
              <T size={14} color="#3d5446">
                Nothing needs you right now.
              </T>
            ) : (
              attention.map((x) => (
                <T key={x} size={14} color="#5a4a10">
                  • {x}
                </T>
              ))
            )}
          </Card>
        </>
      ) : null}

      {tab === 'tasks' ? (
        <>
          {drawn ? (
            <Card tone="cream" delay={140}>
              <T font="display" size={22}>
                Leaderboard 📊
              </T>
              <T size={14} color="#3d5446">
                {s.leaderboardVisible ? 'Everyone can see the leaderboard on the Missions screen.' : 'The leaderboard is hidden from everyone. You still see the scores below.'}
              </T>
              <Btn
                label={s.leaderboardVisible ? 'Hide the leaderboard 🙈' : 'Show the leaderboard 👀'}
                variant={s.leaderboardVisible ? 'white' : 'gold'}
                small
                onPress={async () => {
                  const r = await s.setLeaderboardVisible(!s.leaderboardVisible);
                  toast.show(r.ok ? (s.leaderboardVisible ? 'Leaderboard hidden' : 'Leaderboard is now visible') : r.error);
                }}
              />
            </Card>
          ) : null}

          {drawn ? (
            <Card tone="cream" delay={150}>
              <T font="display" size={22}>
                Scores 🏆
              </T>
              <T size={13} color={C.greyText}>
                Only you can see these numbers. Players see the leaderboard names only.
              </T>
              {showScores ? (
                <>
                  {[...rows]
                    .sort((a, b) => (s.scores[b.id]?.completed ?? 0) - (s.scores[a.id]?.completed ?? 0) || a.name.localeCompare(b.name))
                    .map((m) => (
                      <View key={m.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                        <Character index={m.character} photo={photoOf(m.id)?.photoUrl} size={32} />
                        <T font="bold" size={16} style={{ flex: 1 }} numberOfLines={1}>
                          {m.name}
                        </T>
                        <T size={13} color={C.greyText}>
                          changed {s.scores[m.id]?.passed ?? 0}
                        </T>
                        <T font="display" size={22}>
                          {s.scores[m.id]?.completed ?? 0}
                        </T>
                      </View>
                    ))}
                  <Btn label="Hide scores" variant="white" small onPress={() => setShowScores(false)} />
                </>
              ) : (
                <Btn label="Show scores 👀" variant="gold" small onPress={() => setShowScores(true)} />
              )}
            </Card>
          ) : null}


          {drawn ? (
            <Card tone="cream" delay={160}>
              <T font="display" size={22}>
                Who is Santa to whom 🔒
              </T>
              {pairs ? (
                <>
                  {pairs.map((p) => (
                    <View key={p.giver} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                      <Character index={p.giverCharacter} photo={photoByName(p.giver)} size={30} />
                      <T font="bold" size={14} style={{ flex: 1 }} numberOfLines={1}>
                        {p.giver}
                      </T>
                      <T size={16}>🎁➜</T>
                      <T font="bold" size={14} style={{ flex: 1, textAlign: 'right' }} numberOfLines={1}>
                        {p.recipient}
                      </T>
                      <Character index={p.recipientCharacter} photo={photoByName(p.recipient)} size={30} />
                    </View>
                  ))}
                  <Btn label="Hide again 🙈" variant="white" small onPress={() => setPairs(null)} />
                </>
              ) : (
                <>
                  <T size={14} color="#3d5446">
                    Hidden. Only look if you really need to. You play too, so this shows you your own Santa.
                  </T>
                  <Btn label="Show the pairs 👀" variant="gold" small disabled={busy} onPress={peekPairs} />
                </>
              )}
            </Card>
          ) : null}

          {drawn ? (
            <Card tone="cream" delay={170}>
              <T font="display" size={22}>
                All the tasks 🔒
              </T>
              {taskList ? (
                <>
                  {taskList.length === 0 ? <T size={14}>No tasks yet.</T> : null}
                  {taskList.map((t, i) => (
                    <View key={i} style={{ gap: 4, paddingVertical: 8, borderTopWidth: 2, borderColor: '#e7dfc4' }}>
                      <T font="bold" size={15}>
                        {t.body ?? '(no text)'}
                      </T>
                      <T size={12} color={C.greyText}>
                        {t.giver} ➜ {t.recipient} · {new Date(t.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}
                      </T>
                      <Pill label={TASK_STATUS[t.status]?.[0] ?? t.status} tone={TASK_STATUS[t.status]?.[1] ?? 'grey'} />
                    </View>
                  ))}
                  <Btn label="Hide again 🙈" variant="white" small onPress={() => setTaskList(null)} />
                </>
              ) : (
                <>
                  <T size={14} color="#3d5446">
                    Hidden. Shows every task's text and who gave it to whom.
                  </T>
                  <Btn label="Show all tasks 👀" variant="gold" small disabled={busy} onPress={peekTasks} />
                </>
              )}
            </Card>
          ) : null}
        </>
      ) : null}

      {tab === 'people' ? (
        <>
          <Card delay={180}>
            <T font="display" size={22}>
              Participants
            </T>
            {!drawn && rows.some((m) => m.account !== 'joined') ? (
              <Btn label="One message for everyone 💬" variant="gold" small disabled={busy} onPress={() => setAskAll(true)} />
            ) : null}
            {rows.map((m) => {
              const [accLabel, accTone] = ACCOUNT[m.account];
              return (
                <View key={m.id} style={{ gap: 8, paddingVertical: 10, borderTopWidth: 2, borderColor: '#e7dfc4' }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                    <Character index={m.character} photo={photoOf(m.id)?.photoUrl} size={44} />
                    <View style={{ flex: 1 }}>
                      <T font="display" size={19} numberOfLines={1}>
                        {m.name}
                        {m.role === 'admin' ? ' 👑' : ''}
                      </T>
                      <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap', marginTop: 4 }}>
                        <Pill label={accLabel} tone={accTone} />
                        <Pill label={`${m.giftCount}/3 gifts`} tone={m.giftCount === 3 ? 'green' : 'grey'} />
                        <Pill label={m.ready ? 'Ready' : 'Waiting'} tone={m.ready ? 'green' : 'grey'} />
                      </View>
                    </View>
                  </View>
                  <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
                    {m.account !== 'joined' ? (
                      <Btn small variant="gold" label={m.account === 'invited' ? 'New invite link' : 'Invite 🔗'} onPress={() => invite(m)} />
                    ) : null}
                    <Btn small variant="white" label="Rename" onPress={() => setRenaming({ m, name: m.name })} />
                {m.account === 'joined' && m.id !== me.id ? (
                  <Btn small variant="white" label={m.role === 'admin' ? 'Remove admin' : 'Make admin 👑'} onPress={() => setRoleChange({ m, make: m.role !== 'admin' })} />
                ) : null}
                    <Btn small variant="white" label={photoOf(m.id)?.photoPath ? 'Change photo 📸' : 'Add photo 📸'} disabled={busy} onPress={() => pickPhoto(m)} />
                    {photoOf(m.id)?.photoPath ? <Btn small variant="white" label="Remove photo" disabled={busy} onPress={() => removePhoto(m)} /> : null}
                    {m.ready && !drawn ? (
                      <Btn
                        small
                        variant="white"
                        label="Unlock wishlist"
                        onPress={async () => {
                          const r = await s.unlockMember(m.id);
                          toast.show(r.ok ? `${m.name}'s wishlist unlocked` : r.error);
                        }}
                      />
                    ) : null}
                    {m.account === 'joined' && m.id !== me.id && !drawn ? (
                      <Btn small variant="white" label="Reset login" onPress={() => setResetting(m)} />
                    ) : null}
                    {m.id !== me.id && !drawn ? <Btn small variant="white" label="Remove" onPress={() => setRemoving(m)} /> : null}
                  </View>
                </View>
              );
            })}
          </Card>

          <Card tone="sky" delay={240}>
            <T font="display" size={22}>
              Add a participant ➕
            </T>
            <Field label="Name" value={newName} onChangeText={setNewName} placeholder="e.g. Karthik" error={addError} editable={!drawn} onSubmitEditing={add} />
            <Btn label={busy ? 'Adding…' : 'Add to the team'} variant="green" disabled={drawn || busy} onPress={add} />
            <T size={13} color="#2f4a5e">
              Then tap "Invite" on their row to get a private join link for them. {drawn ? 'The team is locked after the draw.' : ''}
            </T>
          </Card>

        </>
      ) : null}

      {tab === 'controls' ? (
        <>
          {drawn ? (
            <Card tone="gold" delay={270}>
              <T font="display" size={22}>
                Big reveal 🎄
              </T>
              <T size={14} color="#5a4a10">
                {s.revealOpen
                  ? 'The big reveal is open for everyone. Missions are closed and gift sharing is on.'
                  : `It opens for everyone at once on ${s.revealAt ? new Date(s.revealAt).toLocaleString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '…'}. Until then the pairs stay hidden (you can peek in the Tasks tab).`}
              </T>
              {!s.revealOpen ? (
                <>
                  <Btn label="Open it now (can't be undone)" variant="white" small onPress={() => setAskReveal(true)} />
                  <T size={12} color="#5a4a10">
                    Opening early is permanent and visible to the whole team, so it can't be used to peek in secret.
                  </T>
                </>
              ) : null}
            </Card>
          ) : null}

          <Confirm
            visible={askReveal}
            title="Open the big reveal now? 🎅"
            body="Every Santa will be shown to everyone right away, and secret missions will close. This can't be undone."
            yes="Yes, reveal everyone"
            onYes={async () => {
              setAskReveal(false);
              const r = await s.setRevealAt(new Date());
              toast.show(r.ok ? 'The big reveal is open! 🎉' : r.error);
            }}
            onClose={() => setAskReveal(false)}
          />

          <Card tone="red" delay={300}>
            <T font="display" size={22}>
              Danger zone ⚠️
            </T>
            <T size={14} color="#5c2323">
              Resetting starts the game from scratch. It wipes the draw, missions, scores and shared gifts and restores the big reveal date. Everyone except you also loses their login, wishlist and photo; their names stay, so you just send each person a new invite link. Your own login and wishlist are kept.
            </T>
            <Btn
              label="Reset the event"
              variant="white"
              onPress={() => {
                setResetText('');
                setResetError(null);
                setReset(true);
              }}
            />
          </Card>
        </>
      ) : null}


      <Confirm
        visible={!!roleChange}
        title={roleChange?.make ? `Make ${roleChange.m.name} an admin? 👑` : `Remove ${roleChange?.m.name}'s admin rights?`}
        body={roleChange?.make ? 'They will see this whole Admin area: scores, the hidden pairs and tasks, resets and everything else. Only do this for someone you trust.' : 'They go back to being a normal participant.'}
        yes={roleChange?.make ? 'Yes, make admin' : 'Yes, remove'}
        yesVariant={roleChange?.make ? 'green' : 'red'}
        onYes={changeRole}
        onClose={() => setRoleChange(null)}
      />

      {/* invite link */}
      <Sheet visible={!!link} onClose={() => setLink(null)}>
        <T font="display" size={24} center>
          Invite for {link?.name} 💌
        </T>
        <T size={15} center color="#3d5446">
          Send this private link. It works once, for {link?.name} only, and expires in 7 days. Making a new link cancels the old one.
        </T>
        <View style={{ backgroundColor: '#fff', borderWidth: 3, borderColor: C.ink, borderRadius: 14, padding: 10 }}>
          <T size={13}>{link?.url}</T>
        </View>
        <Btn label="Copy link 📋" variant="gold" onPress={() => link && copy(link.url)} />
        <Btn label="Done" variant="white" small onPress={() => setLink(null)} />
      </Sheet>

      {/* rename */}
      <Sheet visible={!!renaming} onClose={() => setRenaming(null)}>
        <T font="display" size={24} center>
          Rename ✏️
        </T>
        <Field label="Name" value={renaming?.name ?? ''} onChangeText={(v) => setRenaming((r) => (r ? { ...r, name: v } : r))} />
        <Btn
          label="Save"
          onPress={async () => {
            if (!renaming) return;
            const r = await s.renameMember(renaming.m.id, renaming.name);
            if (r.ok) setRenaming(null);
            else toast.show(r.error);
          }}
        />
        <Btn label="Cancel" variant="white" small onPress={() => setRenaming(null)} />
      </Sheet>

      <Confirm
        visible={!!removing}
        title={`Remove ${removing?.name}? 🚪`}
        body="Their login and wishlist are deleted. This can't be undone."
        yes="Yes, remove them"
        onYes={async () => {
          const m = removing;
          setRemoving(null);
          if (m) {
            const r = await s.removeMember(m.id);
            toast.show(r.ok ? `${m.name} removed` : r.error);
          }
        }}
        onClose={() => setRemoving(null)}
      />
      <Confirm
        visible={!!resetting}
        title={`Reset ${resetting?.name}'s login? 🔑`}
        body="Use this if they can't get the reset email. Their old login stops working and you get a new join link. Their wishlist stays."
        yes="Reset and make a link"
        yesVariant="gold"
        onYes={async () => {
          const m = resetting;
          setResetting(null);
          if (!m) return;
          const r = await s.resetAccount(m.id);
          if (!r.ok) return toast.show(r.error);
          setLink({ name: m.name, url: r.url, fresh: true });
          copy(r.url);
        }}
        onClose={() => setResetting(null)}
      />
      <Confirm
        visible={askRestart}
        title="Reassign all the Santas? 🔄"
        body="This cancels the current Santas and erases all missions, scores and shared gifts. Everyone keeps their login and wishlist. You then shuffle and start again, and nobody gets a Santa or a person they had before. Everyone will see their new person only after you start."
        yes="Yes, restart"
        yesVariant="red"
        onYes={async () => {
          setAskRestart(false);
          const r = await s.restartDraw();
          toast.show(r.ok ? 'Restarted. Shuffle and start when ready 🔀' : r.error);
          if (r.ok) setAskDraw(true);
        }}
        onClose={() => setAskRestart(false)}
      />
      <Confirm
        visible={askAll}
        title="One message for everyone? 💬"
        body="This makes a fresh link for everyone who hasn't joined and puts them in ONE message. Anyone in the group could open someone else's link first and become that person, so it is safest to send each link privately. Old links stop working."
        yes="Make the message"
        onYes={inviteAll}
        onClose={() => setAskAll(false)}
      />
      <Sheet visible={!!allMsg} onClose={() => setAllMsg(null)}>
        <T font="display" size={24} center>
          Message for WhatsApp 💬
        </T>
        <T size={13} center color="#3d5446">
          Copied. If paste doesn't work, select the text below and copy it.
        </T>
        <Field label="Message" value={allMsg ?? ''} onChangeText={() => {}} multiline />
        <Btn label="Copy again 📋" variant="gold" onPress={() => allMsg && copy(allMsg)} />
        <Btn label="Close" variant="white" small onPress={() => setAllMsg(null)} />
      </Sheet>
      <Sheet visible={askDraw} onClose={closeDraw}>
        <T font="display" size={26} center>
          Start the event? 🚀
        </T>
        {draftPairs ? (
          <>
            <T size={14} center color="#3d5446">
              Here are the Secret Santas. Shuffle as often as you like, then start. Everyone will see their own person as soon as you do. Keep it secret! 🤫
            </T>
            {draftPairs.map((p) => {
              const g = s.members.find((x) => x.name === p.giver);
              const r = s.members.find((x) => x.name === p.recipient);
              return (
                <View key={p.giver} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <Character index={p.giverCharacter} photo={g?.photoUrl} size={34} />
                  <T font="bold" size={15} style={{ flex: 1 }} numberOfLines={1}>
                    {p.giver}
                  </T>
                  <T size={18}>🎁➜</T>
                  <T font="bold" size={15} style={{ flex: 1, textAlign: 'right' }} numberOfLines={1}>
                    {p.recipient}
                  </T>
                  <Character index={p.recipientCharacter} photo={r?.photoUrl} size={34} />
                </View>
              );
            })}
            <Btn label={shuffling ? 'Shuffling…' : 'Shuffle again 🔀'} variant="gold" disabled={shuffling} onPress={shuffle} />
            <Btn label="Start with these 🚀" variant="green" disabled={shuffling} onPress={startEvent} />
          </>
        ) : (
          <>
            <T size={14} center color="#3d5446">
              Starting picks everyone's Secret Santa person and lets everyone see theirs. It can't be re-run unless you reset the event. You can look at the pairs first and shuffle, or start without seeing them. Remember you play too, so looking will show you your own Santa.
            </T>
            <Btn label={shuffling ? 'Shuffling…' : 'Show me the Santas 👀'} variant="gold" disabled={shuffling} onPress={shuffle} />
            <Btn label="Start without looking 🙈" variant="green" disabled={shuffling} onPress={startEvent} />
          </>
        )}
        <Btn label="Cancel" variant="white" small disabled={shuffling} onPress={closeDraw} />
      </Sheet>
      <Sheet visible={reset} onClose={() => setReset(false)}>
        <T font="display" size={24} center>
          Reset the whole event? 💥
        </T>
        <T size={15} center color="#3d5446">
          This erases the draw, and every teammate's login, wishlist and photo (you keep yours). They will each need a new invite link. This can't be undone. Type RESET to confirm.
        </T>
        <Field label="Type RESET" value={resetText} onChangeText={setResetText} autoCapitalize="characters" error={resetError} />
        <Btn
          label="Reset event"
          onPress={async () => {
            const r = await s.resetEvent(resetText.trim().toUpperCase());
            if (!r.ok) return setResetError(r.error);
            setReset(false);
            toast.show('Event reset');
          }}
        />
        <Btn label="Cancel" variant="white" small onPress={() => setReset(false)} />
      </Sheet>
    </Screen>
  );
}
