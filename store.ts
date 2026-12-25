import { create } from "zustand";
import { persist } from "zustand/middleware";

export type ThemeId = "night" | "ink" | "paper" | "sand" | "dusk";
export type Screen = "chats" | "contacts" | "games" | "profile" | "thread" | "channel";

export type Msg = {
  id: string;
  text: string;
  me: boolean;
  ts: number;
  status: "pending" | "sent" | "delivered";
};

export type Chat = {
  peerId: string;
  name: string;
  handle: string;
  last: string;
  lastTs: number;
  unread: number;
  messages: Msg[];
};

export const THEMES: { id: ThemeId; name: string; hint: string }[] = [
  { id: "night", name: "Ночь", hint: "Тёмный, лайм только на кнопках" },
  { id: "ink", name: "Чернила", hint: "Холодный синий акцент" },
  { id: "paper", name: "Бумага", hint: "Светлая, тёмно-зелёный текст кнопок" },
  { id: "sand", name: "Песок", hint: "Тёплая бумага, терракота" },
  { id: "dusk", name: "Сумерки", hint: "Персик на тёмном" },
];

function seed(): Record<string, Chat> {
  const now = Date.now();
  return {
    "FK-DEMO1": {
      peerId: "FK-DEMO1",
      name: "Маша",
      handle: "masha",
      last: "Привет, как интерфейс?",
      lastTs: now - 1000 * 60 * 12,
      unread: 1,
      messages: [
        { id: "a1", text: "Это FULLK. Пиши сюда — отвечу.", me: false, ts: now - 1000 * 60 * 40, status: "delivered" },
        { id: "a2", text: "Привет, как интерфейс?", me: false, ts: now - 1000 * 60 * 12, status: "delivered" },
      ],
    },
    "FK-NEWS1": {
      peerId: "FK-NEWS1",
      name: "FULLK",
      handle: "fullk",
      last: "Темы и игры обновились.",
      lastTs: now - 1000 * 60 * 80,
      unread: 0,
      messages: [
        { id: "b1", text: "Темы и игры обновились.", me: false, ts: now - 1000 * 60 * 80, status: "delivered" },
      ],
    },
  };
}

type CloudUser = { id: string; email: string | null } | null;

type State = {
  theme: ThemeId;
  screen: Screen;
  profileName: string;
  profileHandle: string;
  peerId: string;
  userId: string | null;
  email: string | null;
  chats: Record<string, Chat>;
  active: string | null;
  setTheme: (t: ThemeId) => void;
  setScreen: (s: Screen) => void;
  openChat: (id: string) => void;
  back: () => void;
  send: (text: string) => string | null;
  ingest: (peerId: string, name: string, text: string, id: string, ts: number) => void;
  startChat: (peerId: string) => string | null;
  setProfile: (name: string, handle: string) => void;
  bindCloud: (user: CloudUser, peerId: string, name: string, handle: string) => void;
  signOutLocal: () => void;
  markDelivered: (peerId: string, clientId: string) => void;
};

function uid() {
  return crypto.randomUUID();
}

export const useFk = create<State>()(
  persist(
    (set, get) => ({
      theme: "night",
      screen: "chats",
      profileName: "Гость",
      profileHandle: "guest",
      peerId: "FK-LOCAL",
      userId: null,
      email: null,
      chats: seed(),
      active: null,
      setTheme: (theme) => set({ theme }),
      setScreen: (screen) => set({ screen, active: screen === "thread" ? get().active : null }),
      openChat: (id) =>
        set((s) => ({
          screen: "thread",
          active: id,
          chats: {
            ...s.chats,
            [id]: s.chats[id] ? { ...s.chats[id], unread: 0 } : s.chats[id],
          },
        })),
      back: () => set({ screen: "chats", active: null }),
      send: (text) => {
        const peer = get().active;
        if (!peer || !text.trim()) return null;
        const msg: Msg = { id: uid(), text: text.trim(), me: true, ts: Date.now(), status: "sent" };
        set((s) => {
          const c = s.chats[peer];
          if (!c) return s;
          const next = { ...c, last: text, lastTs: msg.ts, messages: [...c.messages, msg] };
          return { chats: { ...s.chats, [peer]: next } };
        });
        if (peer === "FK-DEMO1") {
          window.setTimeout(() => {
            const reply: Msg = {
              id: uid(),
              text: "Вижу. Тема читается, пузыри нормальные.",
              me: false,
              ts: Date.now(),
              status: "delivered",
            };
            set((s) => {
              const c = s.chats[peer];
              if (!c) return s;
              return {
                chats: {
                  ...s.chats,
                  [peer]: {
                    ...c,
                    last: reply.text,
                    lastTs: reply.ts,
                    unread: s.active === peer ? 0 : c.unread + 1,
                    messages: [...c.messages, reply],
                  },
                },
              };
            });
          }, 700);
        }
        return msg.id;
      },
      ingest: (peerId, name, text, id, ts) =>
        set((s) => {
          const prev = s.chats[peerId] || {
            peerId,
            name,
            handle: peerId.toLowerCase(),
            last: "",
            lastTs: 0,
            unread: 0,
            messages: [],
          };
          if (prev.messages.some((m) => m.id === id)) return s;
          const msg: Msg = { id, text, me: false, ts, status: "delivered" };
          return {
            chats: {
              ...s.chats,
              [peerId]: {
                ...prev,
                name: name || prev.name,
                last: text,
                lastTs: ts,
                unread: s.active === peerId ? 0 : prev.unread + 1,
                messages: [...prev.messages, msg],
              },
            },
          };
        }),
      startChat: (raw) => {
        const peerId = raw.trim().toUpperCase();
        if (!/^FK-[A-Z2-9]{5}$/.test(peerId) && peerId !== "FK-DEMO1" && peerId !== "FK-NEWS1") {
          return "ID вида FK-XXXXX";
        }
        if (peerId === get().peerId) return "Это ваш ID";
        set((s) => {
          if (s.chats[peerId]) return { screen: "thread", active: peerId };
          const chat: Chat = {
            peerId,
            name: peerId,
            handle: peerId.toLowerCase(),
            last: "",
            lastTs: Date.now(),
            unread: 0,
            messages: [],
          };
          return { chats: { ...s.chats, [peerId]: chat }, screen: "thread", active: peerId };
        });
        return null;
      },
      setProfile: (profileName, profileHandle) => set({ profileName, profileHandle }),
      bindCloud: (user, peerId, profileName, profileHandle) =>
        set({
          userId: user?.id ?? null,
          email: user?.email ?? null,
          peerId,
          profileName,
          profileHandle,
        }),
      signOutLocal: () =>
        set({
          userId: null,
          email: null,
          peerId: "FK-LOCAL",
          profileName: "Гость",
          profileHandle: "guest",
        }),
      markDelivered: (peerId, clientId) =>
        set((s) => {
          const c = s.chats[peerId];
          if (!c) return s;
          return {
            chats: {
              ...s.chats,
              [peerId]: {
                ...c,
                messages: c.messages.map((m) => (m.id === clientId ? { ...m, status: "delivered" } : m)),
              },
            },
          };
        }),
    }),
    {
      name: "fullk-ui-v1",
      partialize: (s) => ({
        theme: s.theme,
        profileName: s.profileName,
        profileHandle: s.profileHandle,
        peerId: s.peerId,
        userId: s.userId,
        email: s.email,
        chats: s.chats,
      }),
    },
  ),
);
