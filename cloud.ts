import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export const SUPABASE_URL = "https://geygdwovjihvbseetokx.supabase.co";
export const SUPABASE_KEY = "sb_publishable_OcjtWhAAvEihyh1NHva19Q_njFHWijp";
export const ADMIN_EMAIL = "admin@fullk.app";
export const ADMIN_PEER = "FK-ADMIN";

let client: SupabaseClient | null = null;

export function sb() {
  if (!client) client = createClient(SUPABASE_URL, SUPABASE_KEY);
  return client;
}

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function makePeerId(email?: string | null) {
  if (email && email.toLowerCase() === ADMIN_EMAIL) return ADMIN_PEER;
  let r = "";
  for (let i = 0; i < 5; i++) r += ALPHABET[Math.floor(Math.random() * ALPHABET.length)];
  return `FK-${r}`;
}

export type CloudProfile = {
  id: string;
  peer_id: string;
  username: string;
  display_name: string;
  avatar: string | null;
};

export async function currentSession() {
  const { data } = await sb().auth.getSession();
  return data.session;
}

export async function signIn(email: string, password: string) {
  const { data, error } = await sb().auth.signInWithPassword({ email, password });
  if (error) throw error;
  return data;
}

export async function signUp(email: string, password: string) {
  const { data, error } = await sb().auth.signUp({ email, password });
  if (error) throw error;
  return data;
}

export async function signOutCloud() {
  await sb().auth.signOut();
}

export async function ensureProfile(userId: string, email: string | null): Promise<CloudProfile> {
  const existing = await sb().from("profiles").select("*").eq("id", userId).maybeSingle();
  if (existing.data) return existing.data as CloudProfile;
  const peerId = makePeerId(email);
  const username =
    (email || "user").split("@")[0].toLowerCase().replace(/[^a-z0-9_]/g, "").slice(0, 20) ||
    `user${Math.floor(Math.random() * 9000)}`;
  const ins = await sb()
    .from("profiles")
    .insert({ id: userId, peer_id: peerId, username, display_name: username, avatar: null })
    .select("*")
    .single();
  if (ins.error) {
    const again = await sb().from("profiles").select("*").eq("id", userId).single();
    return again.data as CloudProfile;
  }
  return ins.data as CloudProfile;
}

export async function saveProfile(
  userId: string,
  patch: { username?: string; display_name?: string; avatar?: string | null },
) {
  const { error } = await sb().from("profiles").update(patch).eq("id", userId);
  if (error) throw error;
}

export async function pushMessage(row: {
  client_id: string;
  sender_id: string;
  receiver_id: string;
  text: string;
  sender_name: string;
  sender_avatar: string | null;
  sender_uid: string;
}) {
  const { error } = await sb().from("messages").upsert(row, { onConflict: "client_id", ignoreDuplicates: true });
  if (error) throw error;
}

export async function pullInbox(myId: string, sinceIso: string) {
  const { data, error } = await sb()
    .from("messages")
    .select("*")
    .eq("receiver_id", myId)
    .gt("created_at", sinceIso)
    .order("created_at", { ascending: true })
    .limit(100);
  if (error) throw error;
  return data || [];
}

export async function loadThread(myId: string, peerId: string) {
  const { data, error } = await sb()
    .from("messages")
    .select("*")
    .or(`and(sender_id.eq.${myId},receiver_id.eq.${peerId}),and(sender_id.eq.${peerId},receiver_id.eq.${myId})`)
    .order("created_at", { ascending: true })
    .limit(200);
  if (error) throw error;
  return data || [];
}

export type ChannelMeta = { id: number; title: string; avatar: string | null; owner_id: string | null };
export type ChannelPost = {
  id: string;
  text: string;
  author_id: string;
  created_at: string;
};

export async function loadChannelMeta(): Promise<ChannelMeta> {
  const { data } = await sb().from("channel_meta").select("*").eq("id", 1).maybeSingle();
  if (!data) return { id: 1, title: "FULLK", avatar: null, owner_id: null };
  return {
    id: 1,
    title: (data.title as string) || "FULLK",
    avatar: (data.avatar as string) || null,
    owner_id: (data.owner_id as string) || null,
  };
}

export async function saveChannelMeta(meta: {
  title: string;
  avatar: string | null;
  owner_id: string;
  owner_uid: string;
}) {
  const { error } = await sb().from("channel_meta").upsert({ id: 1, ...meta });
  if (error) throw error;
}

export async function loadPosts() {
  const { data, error } = await sb()
    .from("channel_posts")
    .select("*")
    .order("created_at", { ascending: true })
    .limit(80);
  if (error) throw error;
  return (data || []) as ChannelPost[];
}

export async function loadReactions(ids: string[], myPeer: string) {
  if (!ids.length) return { likes: {} as Record<string, { count: number; mine: boolean }>, views: {} as Record<string, number> };
  const [{ data: lks }, { data: vws }] = await Promise.all([
    sb().from("channel_likes").select("post_id,user_id").in("post_id", ids),
    sb().from("channel_views").select("post_id").in("post_id", ids),
  ]);
  const likes: Record<string, { count: number; mine: boolean }> = {};
  (lks || []).forEach((l) => {
    const id = l.post_id as string;
    likes[id] = likes[id] || { count: 0, mine: false };
    likes[id].count += 1;
    if (l.user_id === myPeer) likes[id].mine = true;
  });
  const views: Record<string, number> = {};
  (vws || []).forEach((v) => {
    const id = v.post_id as string;
    views[id] = (views[id] || 0) + 1;
  });
  return { likes, views };
}

export async function createPost(text: string, authorId: string, authorUid: string) {
  const { error } = await sb().from("channel_posts").insert({ text, author_id: authorId, author_uid: authorUid });
  if (error) throw error;
}

export async function editPost(id: string, text: string) {
  const { error } = await sb().from("channel_posts").update({ text }).eq("id", id);
  if (error) throw error;
}

export async function removePost(id: string) {
  const { error } = await sb().from("channel_posts").delete().eq("id", id);
  if (error) throw error;
}

export async function toggleLike(postId: string, myPeer: string, myUid: string) {
  const { data } = await sb().from("channel_likes").select("id").eq("post_id", postId).eq("user_id", myPeer).maybeSingle();
  if (data?.id) {
    await sb().from("channel_likes").delete().eq("id", data.id);
  } else {
    await sb().from("channel_likes").insert({ post_id: postId, user_id: myPeer, user_uid: myUid });
  }
}

export async function markViews(ids: string[], myPeer: string, myUid: string) {
  if (!ids.length) return;
  await sb()
    .from("channel_views")
    .upsert(
      ids.map((post_id) => ({ post_id, user_id: myPeer, user_uid: myUid })),
      { onConflict: "post_id,user_id", ignoreDuplicates: true },
    );
}
