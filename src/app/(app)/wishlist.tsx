import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import React, { useState } from 'react';
import { Image, Pressable, View } from 'react-native';
import { Confetti, Floaty } from '@/components/Effects';
import { GiftCard } from '@/components/GiftCard';
import { Header } from '@/components/Header';
import { Btn, Card, Confirm, Field, Screen, Sheet, T, Toast, useToast } from '@/components/ui';
import { Gift, useStore } from '@/data/store';
import { C } from '@/theme';

const MAX_BYTES = 5 * 1024 * 1024;
const OK_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

type Draft = {
  id: string | null;
  title: string;
  description: string;
  price: string;
  /** What the preview shows: a fresh local pick, or the existing signed URL. */
  preview: string | null;
  newImageUri: string | null;
  keepPath: string | null;
  oldPath: string | null;
};
const EMPTY: Draft = { id: null, title: '', description: '', price: '', preview: null, newImageUri: null, keepPath: null, oldPath: null };

export default function Wishlist() {
  const { me, gifts, drawn, addGift, updateGift, deleteGift, markReady } = useStore();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [errors, setErrors] = useState<{ title?: string; price?: string; image?: string; form?: string }>({});
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState<Gift | null>(null);
  const [askReady, setAskReady] = useState(false);
  const [boom, setBoom] = useState(0);
  const toast = useToast();
  if (!me) return null;

  const locked = me.ready || drawn;
  const count = gifts.length;

  const openNew = () => {
    setErrors({});
    setDraft({ ...EMPTY });
  };
  const openEdit = (g: Gift) => {
    setErrors({});
    setDraft({
      id: g.id,
      title: g.title,
      description: g.description,
      price: g.price == null ? '' : String(g.price),
      preview: g.imageUrl,
      newImageUri: null,
      keepPath: g.imagePath,
      oldPath: g.imagePath,
    });
  };

  const pickImage = async () => {
    try {
      const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.8, allowsEditing: false });
      if (res.canceled || !res.assets?.[0]) return;
      const a = res.assets[0];
      if (a.mimeType && !OK_TYPES.includes(a.mimeType)) return setErrors((e) => ({ ...e, image: 'Please choose a JPG, PNG or WebP picture.' }));
      if (a.fileSize && a.fileSize > MAX_BYTES) return setErrors((e) => ({ ...e, image: 'That picture is over 5 MB. Try a smaller one.' }));
      setErrors((e) => ({ ...e, image: undefined }));
      setDraft((d) => (d ? { ...d, preview: a.uri, newImageUri: a.uri, keepPath: null } : d));
    } catch {
      setErrors((e) => ({ ...e, image: "Couldn't open your photos. Please try again." }));
    }
  };

  const save = async () => {
    if (!draft || saving) return;
    const next: typeof errors = {};
    const title = draft.title.trim();
    if (!title) next.title = 'Give your gift a name.';
    else if (title.length > 80) next.title = 'Keep the name under 80 characters.';
    let price: number | null = null;
    if (draft.price.trim()) {
      price = Number(draft.price.replace(/[,₹\s]/g, ''));
      if (!Number.isFinite(price) || price < 0 || price > 1000000) next.price = 'Enter a price in rupees, like 499.';
    }
    if (next.title || next.price) return setErrors(next);
    const body = { title, description: draft.description.trim().slice(0, 500), price, newImageUri: draft.newImageUri, keepPath: draft.keepPath };
    setSaving(true);
    const r = draft.id ? await updateGift(draft.id, body, me.id, draft.oldPath) : await addGift(body, me.id);
    setSaving(false);
    if (!r.ok) return setErrors({ form: r.error });
    setDraft(null);
    toast.show(draft.id ? 'Gift updated ✨' : 'Gift added! 🎁');
  };

  const ready = async () => {
    setAskReady(false);
    const r = await markReady();
    if (!r.ok) return toast.show(r.error);
    setBoom((b) => b + 1);
    if (r.drawn) setTimeout(() => router.replace('/reveal'), 1200);
  };

  const slots = [0, 1, 2];
  return (
    <Screen>
      <Toast message={toast.msg} />
      <Confetti fireKey={boom} />
      <Header title="My wishlist" subtitle={locked ? 'Locked in 🔒' : `${count} of 3 gifts`} />

      {locked ? (
        <Card tone="mint" delay={0}>
          <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
            <Floaty amount={5} tilt={6}>
              <T size={44}>🔒</T>
            </Floaty>
            <T size={15} style={{ flex: 1 }}>
              {drawn ? 'The draw is done, so your wishlist is sealed.' : "You're ready! Your wishlist is locked while we wait for everyone else. Need a change? Ask Deva to unlock you."}
            </T>
          </View>
        </Card>
      ) : null}

      {slots.map((i) => {
        const g = gifts[i];
        if (g)
          return (
            <GiftCard key={g.id} gift={g} index={i} delay={i * 70} onEdit={locked ? undefined : () => openEdit(g)} onDelete={locked ? undefined : () => setDeleting(g)} />
          );
        return (
          <Pressable key={`empty${i}`} accessibilityRole="button" accessibilityLabel={`Add gift ${i + 1}`} onPress={locked ? undefined : openNew} disabled={locked}>
            <Card style={{ borderStyle: 'dashed', backgroundColor: '#fff9e8', alignItems: 'center', paddingVertical: 22, opacity: locked ? 0.6 : 1 }} delay={i * 70}>
              <T size={40}>➕</T>
              <T font="display" size={20}>
                Add gift #{i + 1}
              </T>
              <T size={14} color={C.greyText}>
                A name is all you need
              </T>
            </Card>
          </Pressable>
        );
      })}

      {!locked ? (
        <Card tone={count === 3 ? 'gold' : 'cream'} delay={250}>
          <T font="display" size={22} center>
            {count === 3 ? 'All three gifts added!' : `${3 - count} more to go`}
          </T>
          <T size={14} center color="#3d5446">
            Once you tap Ready, your wishlist locks until the draw.
          </T>
          <Btn label="I'm Ready! 🎁" disabled={count !== 3} onPress={() => setAskReady(true)} />
        </Card>
      ) : null}

      <Sheet visible={!!draft} onClose={() => !saving && setDraft(null)}>
        {draft ? (
          <>
            <T font="display" size={26} center>
              {draft.id ? 'Edit gift ✏️' : 'New gift 🎁'}
            </T>
            <Field label="Gift name *" value={draft.title} maxLength={80} onChangeText={(v) => setDraft({ ...draft, title: v })} placeholder="e.g. Cozy socks" error={errors.title} />
            <Field label="Details (optional)" value={draft.description} maxLength={500} multiline onChangeText={(v) => setDraft({ ...draft, description: v })} placeholder="Colour, size, where to find it…" />
            <Field label="Price in ₹ (optional)" value={draft.price} keyboardType="numeric" onChangeText={(v) => setDraft({ ...draft, price: v })} placeholder="499" error={errors.price} />
            <View style={{ gap: 6 }}>
              <T font="bold" size={14}>
                Reference photo (optional)
              </T>
              {draft.preview ? (
                <View style={{ alignItems: 'center', gap: 8 }}>
                  <Image source={{ uri: draft.preview }} style={{ width: 160, height: 160, borderRadius: 18, borderWidth: 3, borderColor: C.ink }} accessibilityLabel="Selected photo preview" />
                  <Btn label="Remove photo" small variant="white" onPress={() => setDraft({ ...draft, preview: null, newImageUri: null, keepPath: null })} />
                </View>
              ) : (
                <Btn label="📷 Choose a photo" variant="white" onPress={pickImage} />
              )}
              <T size={12} color={C.greyText}>
                JPG, PNG or WebP, up to 5 MB.
              </T>
              {errors.image ? (
                <T font="bold" size={13} color={C.redDark}>
                  {errors.image}
                </T>
              ) : null}
            </View>
            {errors.form ? (
              <T font="bold" size={14} color={C.redDark} center>
                {errors.form}
              </T>
            ) : null}
            <Btn label={saving ? 'Saving…' : draft.id ? 'Save changes' : 'Add to wishlist'} onPress={save} disabled={saving} />
            <Btn label="Cancel" variant="white" small onPress={() => setDraft(null)} disabled={saving} />
          </>
        ) : null}
      </Sheet>

      <Confirm
        visible={!!deleting}
        title="Delete this gift? 🗑️"
        body={deleting ? `"${deleting.title}" will be removed from your wishlist.` : ''}
        yes="Yes, delete it"
        onYes={async () => {
          const g = deleting;
          setDeleting(null);
          if (g) {
            const r = await deleteGift(g);
            toast.show(r.ok ? 'Gift deleted' : r.error);
          }
        }}
        onClose={() => setDeleting(null)}
      />
      <Confirm
        visible={askReady}
        title="Ready to lock it in? 🔒"
        body="Your three gifts will be locked and you can't change them after this. Your team will see you're ready."
        yes="Yes, I'm ready!"
        yesVariant="green"
        onYes={ready}
        onClose={() => setAskReady(false)}
      />
    </Screen>
  );
}
