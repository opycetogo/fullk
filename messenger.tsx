import { useEffect, useMemo, useState, type ReactNode } from "react";
import {
  ArrowLeft,
  Check,
  CheckCheck,
  Copy,
  Gamepad2,
  LogOut,
  Megaphone,
  MessageCircle,
  Pencil,
  Plus,
  Radio,
  Search,
  Send,
  Trash2,
  UserRound,
} from "lucide-react";
import { Games } from "@/components/games";
import {
  createPost,
  currentSession,
  editPost,
  ensureProfile,
  loadChannelMeta,
  loadPosts,
  loadReactions,
  loadThread,
  markViews,
  pullInbox,
  pushMessage,
  removePost,
  saveChannelMeta,
  saveProfile,
  signIn,
  signOutCloud,
  signUp,
  toggleLike,
  type ChannelMeta,
  type ChannelPost,
} from "@/lib/fullk/cloud";
import { THEMES, useFk, type ThemeId } from "@/lib/fullk/store";

export function Messenger() {
  const theme = useFk((s) => s.theme);
  const screen = useFk((s) => s.screen);
  const setScreen = useFk((s) => s.setScreen);
  const setTheme = useFk((s) => s.setTheme);
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  return (
    <div className="app-shell">
      {screen === "thread" ? <Thread /> : <Shell screen={screen} setScreen={setScreen} setTheme={setTheme} />}
    </div>
  );
}

function Shell({
  screen,
  setScreen,
  setTheme,
}: {
  screen: string;
  setScreen: (s: "chats" | "channel" | "games" | "profile" | "contacts") => void;
  setTheme: (t: ThemeId) => void;
}) {
  return (
    <>
      <header className="flex items-center justify-between px-4 pb-2 pt-4">
        <div>
          <div className="font-display text-xl font-extrabold tracking-tight">FULLK</div>
          <p className="text-xs text-muted">Сообщения идут через сервер, VPN не нужен</p>
        </div>
        <CloudDot />
      </header>
      <main className="min-h-0 flex-1 overflow-y-auto pb-24">
        {screen === "chats" && <Chats />}
        {screen === "contacts" && <Contacts />}
        {screen === "channel" && <Channel />}
        {screen === "games" && <Games />}
        {screen === "profile" && <Profile setTheme={setTheme} />}
      </main>
      <nav className="absolute inset-x-3 bottom-3 grid grid-cols-4 rounded-2xl border border-border bg-surface p-1 shadow-lg">
        <Tab icon={<MessageCircle size={18} />} label="Чаты" on={screen === "chats" || screen === "contacts"} onClick={() => setScreen("chats")} />
        <Tab icon={<Megaphone size={18} />} label="Канал" on={screen === "channel"} onClick={() => setScreen("channel")} />
        <Tab icon={<Gamepad2 size={18} />} label="Игры" on={screen === "games"} onClick={() => setScreen("games")} />
        <Tab icon={<UserRound size={18} />} label="Профиль" on={screen === "profile"} onClick={() => setScreen("profile")} />
      </nav>
    </>
  );
}

function Tab({ icon, label, on, onClick }: { icon: ReactNode; label: string; on: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-xl text-[11px] font-semibold"
      style={{ background: on ? "color-mix(in srgb, var(--accent) 16%, transparent)" : "transparent", color: on ? "var(--fg)" : "var(--muted)" }}
    >
      {icon}
      {label}
    </button>
  );
}

function CloudDot() {
  const email = useFk((s) => s.email);
  const peerId = useFk((s) => s.peerId);
  return (
    <div className="rounded-full border border-border bg-surface-2 px-3 py-1 text-xs font-semibold text-muted">
      {email ? peerId : "локально"}
    </div>
  );
}

function useInbox() {
  const userId = useFk((s) => s.userId);
  const peerId = useFk((s) => s.peerId);
  const ingest = useFk((s) => s.ingest);
  const bindCloud = useFk((s) => s.bindCloud);
  useEffect(() => {
    let stop = false;
    (async () => {
      try {
        const session = await currentSession();
        if (!session || stop) return;
        const prof = await ensureProfile(session.user.id, session.user.email ?? null);
        if (stop) return;
        bindCloud({ id: session.user.id, email: session.user.email ?? null }, prof.peer_id, prof.display_name, prof.username);
      } catch {
        /* stay local */
      }
    })();
    return () => {
      stop = true;
    };
  }, [bindCloud]);

  useEffect(() => {
    if (!userId || peerId === "FK-LOCAL") return;
    let since = new Date(Date.now() - 1000 * 60 * 60 * 6).toISOString();
    let dead = false;
    const tick = async () => {
      try {
        const rows = await pullInbox(peerId, since);
        if (dead) return;
        rows.forEach((row) => {
          const id = String(row.client_id || row.id);
          const ts = new Date(String(row.created_at)).getTime();
          ingest(String(row.sender_id), String(row.sender_name || row.sender_id), String(row.text || ""), id, ts);
          if (row.created_at && String(row.created_at) > since) since = String(row.created_at);
        });
      } catch {
        /* next tick */
      }
    };
    void tick();
    const id = window.setInterval(tick, 4000);
    return () => {
      dead = true;
      clearInterval(id);
    };
  }, [userId, peerId, ingest]);
}

function Chats() {
  useInbox();
  const chats = useFk((s) => s.chats);
  const openChat = useFk((s) => s.openChat);
  const startChat = useFk((s) => s.startChat);
  const setScreen = useFk((s) => s.setScreen);
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [id, setId] = useState("");
  const [err, setErr] = useState("");
  const list = useMemo(
    () =>
      Object.values(chats)
        .filter((c) => {
          const s = q.trim().toLowerCase();
          if (!s) return true;
          return c.name.toLowerCase().includes(s) || c.peerId.toLowerCase().includes(s);
        })
        .sort((a, b) => b.lastTs - a.lastTs),
    [chats, q],
  );
  return (
    <div className="px-4">
      <div className="mb-3 flex items-center gap-2">
        <div className="flex flex-1 items-center gap-2 rounded-2xl border border-border bg-surface px-3">
          <Search size={16} className="text-muted" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Поиск" className="h-11 w-full bg-transparent text-sm outline-none" />
        </div>
        <button type="button" aria-label="Новый чат" onClick={() => setOpen(true)} className="flex h-11 w-11 items-center justify-center rounded-2xl bg-accent text-accent-fg">
          <Plus size={20} />
        </button>
      </div>
      <button type="button" onClick={() => setScreen("channel")} className="mb-2 flex w-full items-center gap-3 rounded-2xl border border-border bg-surface px-3 py-3 text-left">
        <span className="flex h-11 w-11 items-center justify-center rounded-full bg-surface-2"><Radio size={18} /></span>
        <span>
          <span className="block font-semibold">Канал FULLK</span>
          <span className="text-sm text-muted">Посты, правки, лайки</span>
        </span>
      </button>
      {list.map((c) => (
        <button key={c.peerId} type="button" onClick={() => openChat(c.peerId)} className="flex w-full items-center gap-3 border-b border-border py-3 text-left">
          <Avatar name={c.name} />
          <span className="min-w-0 flex-1">
            <span className="flex items-baseline justify-between gap-2">
              <span className="truncate font-semibold">{c.name}</span>
              <span className="shrink-0 text-[11px] text-muted">{c.lastTs ? time(c.lastTs) : ""}</span>
            </span>
            <span className="mt-0.5 flex items-center justify-between gap-2">
              <span className="truncate text-sm text-muted">{c.last || "Нет сообщений"}</span>
              {c.unread > 0 && <span className="rounded-full bg-accent px-2 text-xs font-bold text-accent-fg">{c.unread}</span>}
            </span>
          </span>
        </button>
      ))}
      {!list.length && <p className="py-10 text-center text-sm text-muted">Чатов нет. Начните по ID.</p>}
      {open && (
        <Modal title="Новый чат" onClose={() => setOpen(false)}>
          <input value={id} onChange={(e) => setId(e.target.value.toUpperCase())} placeholder="FK-XXXXX" className="h-12 w-full rounded-xl border border-border bg-surface-2 px-3 outline-none" />
          {err && <p className="text-sm text-danger">{err}</p>}
          <button
            type="button"
            className="h-12 rounded-xl bg-accent font-bold text-accent-fg"
            onClick={() => {
              const e = startChat(id);
              if (e) setErr(e);
              else setOpen(false);
            }}
          >
            Открыть
          </button>
        </Modal>
      )}
    </div>
  );
}

function Contacts() {
  const chats = useFk((s) => s.chats);
  const openChat = useFk((s) => s.openChat);
  return (
    <div className="px-4">
      {Object.values(chats).map((c) => (
        <button key={c.peerId} type="button" onClick={() => openChat(c.peerId)} className="flex w-full items-center gap-3 py-3 text-left">
          <Avatar name={c.name} />
          <span>
            <span className="block font-semibold">{c.name}</span>
            <span className="text-xs text-muted">{c.peerId}</span>
          </span>
        </button>
      ))}
    </div>
  );
}

function Thread() {
  const active = useFk((s) => s.active);
  const chats = useFk((s) => s.chats);
  const back = useFk((s) => s.back);
  const send = useFk((s) => s.send);
  const ingest = useFk((s) => s.ingest);
  const peerId = useFk((s) => s.peerId);
  const userId = useFk((s) => s.userId);
  const name = useFk((s) => s.profileName);
  const chat = active ? chats[active] : null;
  const [text, setText] = useState("");
  const [find, setFind] = useState("");
  useEffect(() => {
    if (!active || !userId || peerId === "FK-LOCAL") return;
    let dead = false;
    loadThread(peerId, active)
      .then((rows) => {
        if (dead) return;
        rows.forEach((row) => {
          const mine = row.sender_id === peerId;
          if (mine) return;
          ingest(active, String(row.sender_name || active), String(row.text || ""), String(row.client_id || row.id), new Date(String(row.created_at)).getTime());
        });
      })
      .catch(() => undefined);
    return () => {
      dead = true;
    };
  }, [active, userId, peerId, ingest]);
  if (!chat) return null;
  const shown = chat.messages.filter((m) => !find || m.text.toLowerCase().includes(find.toLowerCase()));
  return (
    <div className="flex h-full flex-col">
      <header className="flex items-center gap-2 border-b border-border px-3 py-3">
        <button type="button" aria-label="Назад" onClick={back} className="flex h-10 w-10 items-center justify-center rounded-xl bg-surface-2">
          <ArrowLeft size={18} />
        </button>
        <Avatar name={chat.name} />
        <div className="min-w-0 flex-1">
          <div className="truncate font-semibold">{chat.name}</div>
          <div className="truncate text-xs text-muted">{chat.peerId}</div>
        </div>
      </header>
      <div className="px-3 pt-2">
        <input value={find} onChange={(e) => setFind(e.target.value)} placeholder="Найти в переписке" className="h-10 w-full rounded-xl border border-border bg-surface px-3 text-sm outline-none" />
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto px-3 py-3">
        {shown.map((m) => (
          <div key={m.id} className="max-w-[80%] rounded-2xl px-3 py-2" style={{ alignSelf: m.me ? "flex-end" : "flex-start", background: m.me ? "var(--bubble-me)" : "var(--bubble-them)", color: m.me ? "var(--bubble-me-fg)" : "var(--bubble-them-fg)" }}>
            <p className="whitespace-pre-wrap text-[15px] leading-snug">{m.text}</p>
            <div className="mt-1 flex items-center justify-end gap-1 text-[10px] opacity-70">
              <span>{time(m.ts)}</span>
              {m.me && (m.status === "delivered" ? <CheckCheck size={12} /> : <Check size={12} />)}
            </div>
          </div>
        ))}
      </div>
      <form
        className="flex gap-2 border-t border-border p-3"
        onSubmit={(e) => {
          e.preventDefault();
          const id = send(text);
          const body = text.trim();
          setText("");
          if (id && userId && peerId !== "FK-LOCAL" && active && active !== "FK-DEMO1" && active !== "FK-NEWS1") {
            pushMessage({
              client_id: id,
              sender_id: peerId,
              receiver_id: active,
              text: body,
              sender_name: name,
              sender_avatar: null,
              sender_uid: userId,
            }).catch(() => undefined);
          }
        }}
      >
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Сообщение" className="h-12 flex-1 rounded-2xl border border-border bg-surface-2 px-4 outline-none" />
        <button type="submit" aria-label="Отправить" className="flex h-12 w-12 items-center justify-center rounded-2xl bg-accent text-accent-fg">
          <Send size={18} />
        </button>
      </form>
    </div>
  );
}

function Channel() {
  const peerId = useFk((s) => s.peerId);
  const userId = useFk((s) => s.userId);
  const [meta, setMeta] = useState<ChannelMeta>({ id: 1, title: "FULLK", avatar: null, owner_id: null });
  const [posts, setPosts] = useState<ChannelPost[]>([]);
  const [likes, setLikes] = useState<Record<string, { count: number; mine: boolean }>>({});
  const [views, setViews] = useState<Record<string, number>>({});
  const [text, setText] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [titleOpen, setTitleOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [note, setNote] = useState("");
  const owner = Boolean(userId && (meta.owner_id === peerId || meta.owner_id === null || peerId === "FK-ADMIN"));

  async function refresh() {
    if (!userId) return;
    const m = await loadChannelMeta();
    setMeta(m);
    setTitle(m.title);
    const list = await loadPosts();
    setPosts(list);
    const ids = list.map((p) => p.id);
    const r = await loadReactions(ids, peerId);
    setLikes(r.likes);
    setViews(r.views);
    await markViews(ids, peerId, userId);
  }

  useEffect(() => {
    if (!userId) return;
    void refresh().catch((e) => setNote(e instanceof Error ? e.message : "Канал не загрузился"));
    const id = window.setInterval(() => {
      void refresh().catch(() => undefined);
    }, 8000);
    return () => clearInterval(id);
  }, [userId, peerId]);

  if (!userId) {
    return (
      <div className="px-4">
        <h1 className="font-display text-2xl font-extrabold">Канал</h1>
        <p className="mt-2 text-sm text-muted">Войдите в профиль тем же аккаунтом FULLK — тогда можно публиковать, править и удалять посты. Сообщения читателей идут по HTTPS, без VPN.</p>
      </div>
    );
  }

  return (
    <div className="px-4">
      <div className="mb-3 flex items-start justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-extrabold">{meta.title}</h1>
          <p className="text-sm text-muted">{owner ? "Вы ведёте канал" : "Только чтение"} · {posts.length} постов</p>
        </div>
        {owner && (
          <button type="button" onClick={() => setTitleOpen(true)} className="rounded-xl border border-border px-3 py-2 text-sm font-semibold">
            Настройки
          </button>
        )}
      </div>
      {note && <p className="mb-2 text-sm text-danger">{note}</p>}
      <div className="flex flex-col gap-3">
        {[...posts].reverse().map((p) => (
          <article key={p.id} className="rounded-2xl border border-border bg-surface p-3">
            {editing === p.id ? (
              <textarea value={draft} onChange={(e) => setDraft(e.target.value)} className="min-h-20 w-full rounded-xl border border-border bg-surface-2 p-2 text-sm outline-none" />
            ) : (
              <p className="whitespace-pre-wrap text-[15px] leading-relaxed">{p.text}</p>
            )}
            <div className="mt-2 flex items-center gap-2 text-xs text-muted">
              <button
                type="button"
                className="rounded-lg border border-border px-2 py-1 font-semibold"
                style={{ background: likes[p.id]?.mine ? "var(--accent)" : "transparent", color: likes[p.id]?.mine ? "var(--accent-fg)" : "var(--fg)" }}
                onClick={() => {
                  if (!userId) return;
                  void toggleLike(p.id, peerId, userId).then(refresh).catch((e) => setNote(String(e.message || e)));
                }}
              >
                Нравится {likes[p.id]?.count || 0}
              </button>
              <span>Просмотры {views[p.id] || 0}</span>
              <span className="ml-auto">{time(new Date(p.created_at).getTime())}</span>
              {owner && editing !== p.id && (
                <>
                  <button type="button" aria-label="Править" onClick={() => { setEditing(p.id); setDraft(p.text); }}><Pencil size={14} /></button>
                  <button type="button" aria-label="Удалить" onClick={() => void removePost(p.id).then(refresh).catch((e) => setNote(String(e.message || e)))}><Trash2 size={14} /></button>
                </>
              )}
              {owner && editing === p.id && (
                <button
                  type="button"
                  className="font-bold text-fg"
                  onClick={() => {
                    void editPost(p.id, draft.trim()).then(() => { setEditing(null); return refresh(); }).catch((e) => setNote(String(e.message || e)));
                  }}
                >
                  Сохранить
                </button>
              )}
            </div>
          </article>
        ))}
      </div>
      {owner && (
        <form
          className="mt-3 flex flex-col gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!text.trim() || !userId) return;
            const claim = meta.owner_id ? Promise.resolve() : saveChannelMeta({ title: meta.title, avatar: meta.avatar, owner_id: peerId, owner_uid: userId });
            void claim
              .then(() => createPost(text.trim(), peerId, userId))
              .then(() => { setText(""); return refresh(); })
              .catch((err) => setNote(err instanceof Error ? err.message : "Не отправилось"));
          }}
        >
          <textarea value={text} onChange={(e) => setText(e.target.value)} placeholder="Новый пост" className="min-h-24 w-full rounded-2xl border border-border bg-surface p-3 outline-none" />
          <button type="submit" className="h-12 rounded-xl bg-accent font-bold text-accent-fg">Опубликовать</button>
        </form>
      )}
      {titleOpen && (
        <Modal title="Канал" onClose={() => setTitleOpen(false)}>
          <input value={title} onChange={(e) => setTitle(e.target.value)} className="h-12 rounded-xl border border-border bg-surface-2 px-3 outline-none" />
          <button
            type="button"
            className="h-12 rounded-xl bg-accent font-bold text-accent-fg"
            onClick={() => {
              if (!userId) return;
              void saveChannelMeta({ title: title.trim() || "FULLK", avatar: meta.avatar, owner_id: peerId, owner_uid: userId })
                .then(() => { setTitleOpen(false); return refresh(); })
                .catch((e) => setNote(e instanceof Error ? e.message : "Ошибка"));
            }}
          >
            Сохранить название
          </button>
        </Modal>
      )}
    </div>
  );
}

function Profile({ setTheme }: { setTheme: (t: ThemeId) => void }) {
  const theme = useFk((s) => s.theme);
  const name = useFk((s) => s.profileName);
  const handle = useFk((s) => s.profileHandle);
  const peerId = useFk((s) => s.peerId);
  const email = useFk((s) => s.email);
  const userId = useFk((s) => s.userId);
  const setProfile = useFk((s) => s.setProfile);
  const bindCloud = useFk((s) => s.bindCloud);
  const signOutLocal = useFk((s) => s.signOutLocal);
  const [mail, setMail] = useState("");
  const [pass, setPass] = useState("");
  const [err, setErr] = useState("");
  const [edit, setEdit] = useState(false);
  const [n, setN] = useState(name);
  const [h, setH] = useState(handle);
  const [copied, setCopied] = useState(false);

  async function enter(reg: boolean) {
    setErr("");
    try {
      const data = reg ? await signUp(mail.trim(), pass) : await signIn(mail.trim(), pass);
      const user = data.user || (await currentSession())?.user;
      if (!user) throw new Error("Проверьте почту и подтвердите аккаунт");
      const prof = await ensureProfile(user.id, user.email ?? mail);
      bindCloud({ id: user.id, email: user.email ?? mail }, prof.peer_id, prof.display_name, prof.username);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Ошибка входа");
    }
  }

  return (
    <div className="flex flex-col gap-4 px-4">
      <div className="flex items-center gap-3">
        <Avatar name={name} large />
        <div>
          <div className="font-display text-2xl font-extrabold">{name}</div>
          <div className="text-sm text-muted">@{handle}</div>
        </div>
      </div>
      <div className="flex items-center justify-between rounded-2xl border border-border bg-surface px-3 py-3">
        <span className="font-mono text-sm font-semibold">{peerId}</span>
        <button
          type="button"
          className="flex items-center gap-1 text-sm font-semibold"
          onClick={() => {
            void navigator.clipboard.writeText(peerId);
            setCopied(true);
            setTimeout(() => setCopied(false), 1200);
          }}
        >
          <Copy size={14} /> {copied ? "Ок" : "Копировать"}
        </button>
      </div>
      <section>
        <h2 className="mb-2 text-sm font-bold text-muted">Тема</h2>
        <div className="grid grid-cols-1 gap-2">
          {THEMES.map((t) => (
            <button key={t.id} type="button" onClick={() => setTheme(t.id)} className="flex items-center justify-between rounded-2xl border px-3 py-3 text-left" style={{ borderColor: theme === t.id ? "var(--accent)" : "var(--border)", background: "var(--surface)" }}>
              <span>
                <span className="block font-semibold">{t.name}</span>
                <span className="text-xs text-muted">{t.hint}</span>
              </span>
              {theme === t.id && <Check size={16} />}
            </button>
          ))}
        </div>
      </section>
      {email ? (
        <>
          <button type="button" className="h-12 rounded-xl border border-border font-semibold" onClick={() => { setN(name); setH(handle); setEdit(true); }}>
            Имя и ник
          </button>
          <button
            type="button"
            className="flex h-12 items-center justify-center gap-2 rounded-xl border border-border font-semibold"
            onClick={() => {
              void signOutCloud();
              signOutLocal();
            }}
          >
            <LogOut size={16} /> Выйти
          </button>
        </>
      ) : (
        <form className="flex flex-col gap-2 rounded-2xl border border-border bg-surface p-3" onSubmit={(e) => { e.preventDefault(); void enter(false); }}>
          <h2 className="font-semibold">Вход в FULLK</h2>
          <p className="text-xs text-muted">Тот же аккаунт, что на старом сайте. После входа чаты и канал синхронизируются через Supabase.</p>
          <input value={mail} onChange={(e) => setMail(e.target.value)} placeholder="Email" className="h-11 rounded-xl border border-border bg-surface-2 px-3 outline-none" />
          <input value={pass} onChange={(e) => setPass(e.target.value)} type="password" placeholder="Пароль" className="h-11 rounded-xl border border-border bg-surface-2 px-3 outline-none" />
          {err && <p className="text-sm text-danger">{err}</p>}
          <button type="submit" className="h-11 rounded-xl bg-accent font-bold text-accent-fg">Войти</button>
          <button type="button" className="h-11 rounded-xl border border-border font-semibold" onClick={() => void enter(true)}>Регистрация</button>
        </form>
      )}
      {edit && (
        <Modal title="Профиль" onClose={() => setEdit(false)}>
          <input value={n} onChange={(e) => setN(e.target.value)} className="h-11 rounded-xl border border-border bg-surface-2 px-3 outline-none" />
          <input value={h} onChange={(e) => setH(e.target.value.toLowerCase())} className="h-11 rounded-xl border border-border bg-surface-2 px-3 outline-none" />
          <button
            type="button"
            className="h-11 rounded-xl bg-accent font-bold text-accent-fg"
            onClick={() => {
              const handleClean = h.replace(/[^a-z0-9_]/g, "").slice(0, 24) || "user";
              setProfile(n.trim() || "Пользователь", handleClean);
              if (userId) void saveProfile(userId, { display_name: n.trim() || "Пользователь", username: handleClean }).catch(() => undefined);
              setEdit(false);
            }}
          >
            Сохранить
          </button>
        </Modal>
      )}
    </div>
  );
}

function Avatar({ name, large }: { name: string; large?: boolean }) {
  return (
    <span className="flex shrink-0 items-center justify-center rounded-full border border-border bg-surface-2 font-bold" style={{ width: large ? 64 : 44, height: large ? 64 : 44 }}>
      {(name || "?").slice(0, 1).toUpperCase()}
    </span>
  );
}

function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return (
    <div className="absolute inset-0 z-20 flex items-end bg-black/50 p-3" onClick={onClose}>
      <div className="flex w-full flex-col gap-3 rounded-3xl border border-border bg-surface p-4" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between">
          <h2 className="font-display text-lg font-extrabold">{title}</h2>
          <button type="button" onClick={onClose} className="text-sm text-muted">Закрыть</button>
        </div>
        {children}
      </div>
    </div>
  );
}

function time(ts: number) {
  const d = new Date(ts);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}
