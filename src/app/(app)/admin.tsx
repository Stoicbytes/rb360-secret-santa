import * as Clipboard from 'expo-clipboard';
import { Redirect } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, Switch, View } from 'react-native';
import { Character } from '@/components/Character';
import { Header } from '@/components/Header';
import { Btn, Card, Confirm, Field, Pill, ProgressBar, Screen, Sheet, T, Toast, useToast } from '@/components/ui';
import { Member, useStore } from '@/data/store';
import { C } from '@/theme';

const ACCOUNT = { joined: ['Joined', 'green'], invited: ['Invited', 'sky'], not_invited: ['Not invited', 'grey'] } as const;

export default function Admin() {
  const s = useStore();
  const { me, members, readyCount, drawn, autoDraw, allReady } = s;
  const [newName, setNewName] = useState('');
  const [addError, setAddError] = useState<string | null>(null);
  const [link, setLink] = useState<{ name: string; url: string } | null>(null);
  const [removing, setRemoving] = useState<Member | null>(null);
  const [renaming, setRenaming] = useState<{ m: Member; name: string } | null>(null);
  const [askDraw, setAskDraw] = useState(false);
  const [reset, setReset] = useState(false);
  const [resetText, setResetText] = useState('');
  const [resetError, setResetError] = useState<string | null>(null);
  const toast = useToast();

  if (!me) return null;
  if (me.role !== 'admin') return <Redirect href="/home" />;

  const joined = members.filter((m) => m.account === 'joined').length;
  const wishlistsDone = members.filter((m) => m.gifts.length === 3).length;

  const add = () => {
    const r = s.addMember(newName);
    if (!r.ok) return setAddError(r.error);
    setAddError(null);
    setNewName('');
    toast.show('Added to the team! 🎉');
  };

  const invite = async (m: Member) => {
    const url = s.inviteLink(m.id);
    setLink({ name: m.name, url });
    try {
      await Clipboard.setStringAsync(url);
      toast.show('Invite link copied 📋');
    } catch {
      /* the sheet shows the link to copy by hand */
    }
  };

  return (
    <Screen>
      <Toast message={toast.msg} />
      <Header title="Admin" subtitle="Event control room 🛠️" />

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
        {[
          { label: 'JOINED', value: `${joined}/${members.length}`, bar: joined },
          { label: 'WISHLISTS', value: `${wishlistsDone}/${members.length}`, bar: wishlistsDone },
          { label: 'READY', value: `${readyCount}/${members.length}`, bar: readyCount },
        ].map((x, i) => (
          <Card key={x.label} style={{ flexGrow: 1, flexBasis: 150 }} delay={i * 60}>
            <T font="bold" size={13} color={C.greyText}>
              {x.label}
            </T>
            <T font="display" size={30}>
              {x.value}
            </T>
            <ProgressBar value={x.bar} max={members.length} />
          </Card>
        ))}
      </View>

      <Card tone={drawn ? 'mint' : 'gold'} delay={120}>
        <T font="display" size={22}>
          {drawn ? 'Draw complete 🎉' : 'Draw not run yet'}
        </T>
        <T size={14} color="#3d5446">
          {drawn
            ? "Everyone has their person. For privacy, this page can't show who got whom. Not even you."
            : allReady
              ? 'Everyone is ready!'
              : `${members.length - readyCount} people still need to ready up. The draw can't run until everyone has.`}
        </T>
        {!drawn ? (
          <>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
              <View style={{ flex: 1 }}>
                <T font="bold" size={16}>
                  Draw automatically
                </T>
                <T size={13} color={C.greyText}>
                  Runs by itself when the last person is ready.
                </T>
              </View>
              <Switch value={autoDraw} onValueChange={s.setAutoDraw} trackColor={{ true: C.mintDark, false: '#bbb' }} thumbColor="#fff" accessibilityLabel="Draw automatically" />
            </View>
            <Btn label="Run the draw now 🎲" variant="red" disabled={!allReady} onPress={() => setAskDraw(true)} />
          </>
        ) : null}
      </Card>

      <Card delay={180}>
        <T font="display" size={22}>
          Participants
        </T>
        {members.map((m) => {
          const [accLabel, accTone] = ACCOUNT[m.account];
          return (
            <View key={m.id} style={{ gap: 8, paddingVertical: 10, borderTopWidth: 2, borderColor: '#e7dfc4' }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <Character index={m.character} size={44} />
                <View style={{ flex: 1 }}>
                  <T font="display" size={19} numberOfLines={1}>
                    {m.name}
                    {m.role === 'admin' ? ' 👑' : ''}
                  </T>
                  <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap', marginTop: 4 }}>
                    <Pill label={accLabel} tone={accTone} />
                    <Pill label={`${m.gifts.length}/3 gifts`} tone={m.gifts.length === 3 ? 'green' : 'grey'} />
                    <Pill label={m.ready ? 'Ready' : 'Waiting'} tone={m.ready ? 'green' : 'grey'} />
                  </View>
                </View>
              </View>
              <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
                {m.account !== 'joined' ? <Btn small variant="gold" label={m.account === 'invited' ? 'Copy link again' : 'Invite 🔗'} onPress={() => invite(m)} /> : null}
                <Btn small variant="white" label="Rename" onPress={() => setRenaming({ m, name: m.name })} />
                {m.ready && !drawn ? (
                  <Btn
                    small
                    variant="white"
                    label="Unlock wishlist"
                    onPress={() => {
                      s.unlockMember(m.id);
                      toast.show(`${m.name}'s wishlist unlocked`);
                    }}
                  />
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
        <Btn label="Add to the team" variant="green" disabled={drawn} onPress={add} />
        <T size={13} color="#2f4a5e">
          Then tap "Invite" on their row to get a private join link for them. {drawn ? 'The team is locked after the draw.' : ''}
        </T>
      </Card>

      <Card tone="red" delay={300}>
        <T font="display" size={22}>
          Danger zone ⚠️
        </T>
        <T size={14} color="#5c2323">
          Resetting wipes the draw and unlocks every wishlist so everyone has to ready up again. Wishlists and accounts are kept.
        </T>
        <Btn label="Reset the event" variant="white" onPress={() => { setResetText(''); setResetError(null); setReset(true); }} />
      </Card>

      {/* invite link */}
      <Sheet visible={!!link} onClose={() => setLink(null)}>
        <T font="display" size={24} center>
          Invite for {link?.name} 💌
        </T>
        <T size={15} center color="#3d5446">
          Send this private link. It lets only {link?.name} set a password and join.
        </T>
        <View style={{ backgroundColor: '#fff', borderWidth: 3, borderColor: C.ink, borderRadius: 14, padding: 10 }}>
          <T size={13} style={{ fontFamily: undefined }}>
            {link?.url}
          </T>
        </View>
        <Btn
          label="Copy link 📋"
          variant="gold"
          onPress={async () => {
            if (link) await Clipboard.setStringAsync(link.url).catch(() => {});
            toast.show('Copied! 📋');
          }}
        />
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
          onPress={() => {
            if (!renaming) return;
            const r = s.renameMember(renaming.m.id, renaming.name);
            if (r.ok) setRenaming(null);
            else toast.show(r.error);
          }}
        />
        <Btn label="Cancel" variant="white" small onPress={() => setRenaming(null)} />
      </Sheet>

      <Confirm
        visible={!!removing}
        title={`Remove ${removing?.name}? 🚪`}
        body="They lose access and their wishlist is deleted. This can't be undone."
        yes="Yes, remove them"
        onYes={() => {
          if (removing) {
            const r = s.removeMember(removing.id);
            toast.show(r.ok ? `${removing.name} removed` : r.error);
          }
          setRemoving(null);
        }}
        onClose={() => setRemoving(null)}
      />
      <Confirm
        visible={askDraw}
        title="Run the draw? 🎲"
        body="This picks everyone's Secret Santa person at random. It can't be re-run unless you reset the event."
        yes="Draw the names!"
        yesVariant="green"
        onYes={() => {
          setAskDraw(false);
          const r = s.runDraw();
          toast.show(r.ok ? 'The draw is done! 🎉' : r.error);
        }}
        onClose={() => setAskDraw(false)}
      />
      <Sheet visible={reset} onClose={() => setReset(false)}>
        <T font="display" size={24} center>
          Reset the whole event? 💥
        </T>
        <T size={15} center color="#3d5446">
          This erases the draw and makes everyone ready up again. Type RESET to confirm.
        </T>
        <Field label="Type RESET" value={resetText} onChangeText={setResetText} autoCapitalize="characters" error={resetError} />
        <Btn
          label="Reset event"
          onPress={() => {
            const r = s.resetEvent(resetText.trim());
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
