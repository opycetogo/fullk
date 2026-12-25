import { useEffect, useRef, useState } from "react";
import { ArrowLeft } from "lucide-react";

type GameId = "menu" | "2048" | "memory" | "ttt" | "snake" | "mines";

const CARDS: { id: Exclude<GameId, "menu">; title: string; text: string }[] = [
  { id: "2048", title: "2048", text: "Свайп или стрелки. Рекорд на устройстве." },
  { id: "memory", title: "Пары", text: "Восемь пар, меньше ходов — лучше." },
  { id: "ttt", title: "Крестики", text: "Против бота, который не зевает." },
  { id: "snake", title: "Змейка", text: "Свайп по полю. Без туннеля, всё локально." },
  { id: "mines", title: "Мины", text: "8×8, десять мин. Долгий тап — флаг." },
];

export function Games() {
  const [game, setGame] = useState<GameId>("menu");
  if (game === "menu") {
    return (
      <div className="flex flex-col gap-3 px-4 pb-6">
        <h1 className="font-display text-2xl font-extrabold tracking-tight">Игры</h1>
        <p className="text-sm text-muted">Пять мини-игр, очки остаются на этом устройстве.</p>
        <div className="flex flex-col gap-2">
          {CARDS.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setGame(c.id)}
              className="rounded-2xl border border-border bg-surface px-4 py-4 text-left shadow-sm"
            >
              <div className="text-base font-bold">{c.title}</div>
              <div className="mt-1 text-sm text-muted">{c.text}</div>
            </button>
          ))}
        </div>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-3 px-4 pb-6">
      <button type="button" onClick={() => setGame("menu")} className="flex w-fit items-center gap-1 rounded-xl bg-surface-2 px-3 py-2 text-sm font-semibold">
        <ArrowLeft size={16} /> К играм
      </button>
      {game === "2048" && <Game2048 />}
      {game === "memory" && <Memory />}
      {game === "ttt" && <Ttt />}
      {game === "snake" && <Snake />}
      {game === "mines" && <Mines />}
    </div>
  );
}

function Game2048() {
  const [grid, setGrid] = useState(() => spawn(spawn(empty())));
  const [score, setScore] = useState(0);
  const [best, setBest] = useState(0);
  const [over, setOver] = useState(false);
  useEffect(() => {
    const b = Number(localStorage.getItem("fullk_2048_best") || 0);
    setBest(b);
  }, []);
  function restart() {
    setGrid(spawn(spawn(empty())));
    setScore(0);
    setOver(false);
  }
  function go(dir: Dir) {
    if (over) return;
    const { next, gained, moved } = slideGrid(grid, dir);
    if (!moved) return;
    const withTile = spawn(next);
    const s = score + gained;
    setScore(s);
    setGrid(withTile);
    if (s > best) {
      setBest(s);
      localStorage.setItem("fullk_2048_best", String(s));
    }
    if (!canMove(withTile)) setOver(true);
  }
  useSwipe(go);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const map: Record<string, Dir> = { ArrowLeft: "left", ArrowRight: "right", ArrowUp: "up", ArrowDown: "down" };
      if (map[e.key]) {
        e.preventDefault();
        go(map[e.key]);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
  return (
    <div>
      <div className="mb-3 flex items-end justify-between">
        <h2 className="font-display text-xl font-extrabold">2048</h2>
        <div className="text-sm text-muted">
          Счёт <b className="text-fg">{score}</b> · рекорд <b className="text-fg">{best}</b>
        </div>
      </div>
      <div className="relative mx-auto grid aspect-square w-full max-w-sm grid-cols-4 gap-2 rounded-3xl border border-border bg-surface p-2">
        {grid.flat().map((v, i) => (
          <div key={i} className="flex items-center justify-center rounded-xl bg-surface-2 text-lg font-extrabold" style={{ color: v ? "var(--fg)" : "transparent", background: tileBg(v) }}>
            {v || ""}
          </div>
        ))}
        {over && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 rounded-3xl bg-bg/90">
            <div className="text-lg font-extrabold">Поле закрыто</div>
            <button type="button" className="rounded-xl bg-accent px-4 py-2 font-bold text-accent-fg" onClick={restart}>
              Ещё раз
            </button>
          </div>
        )}
      </div>
      <button type="button" className="mt-3 w-full rounded-xl border border-border py-3 font-semibold" onClick={restart}>
        Новая игра
      </button>
    </div>
  );
}

type Dir = "left" | "right" | "up" | "down";
function empty() {
  return Array.from({ length: 4 }, () => Array(4).fill(0));
}
function spawn(g: number[][]) {
  const spots: [number, number][] = [];
  g.forEach((row, r) => row.forEach((v, c) => !v && spots.push([r, c])));
  if (!spots.length) return g;
  const [r, c] = spots[Math.floor(Math.random() * spots.length)];
  const n = g.map((row) => row.slice());
  n[r][c] = Math.random() < 0.9 ? 2 : 4;
  return n;
}
function slideRow(row: number[]) {
  const a = row.filter(Boolean);
  let gained = 0;
  for (let i = 0; i < a.length - 1; i++) {
    if (a[i] === a[i + 1]) {
      a[i] *= 2;
      gained += a[i];
      a[i + 1] = 0;
    }
  }
  const b = a.filter(Boolean);
  while (b.length < 4) b.push(0);
  return { row: b, gained };
}
function slideGrid(g: number[][], dir: Dir) {
  let gained = 0;
  let moved = false;
  const n = g.map((r) => r.slice());
  const apply = (rows: number[][]) => {
    rows.forEach((row, i) => {
      const s = slideRow(row);
      gained += s.gained;
      if (s.row.join() !== row.join()) moved = true;
      rows[i] = s.row;
    });
  };
  if (dir === "left") apply(n);
  if (dir === "right") {
    const rev = n.map((r) => [...r].reverse());
    apply(rev);
    rev.forEach((r, i) => (n[i] = r.reverse()));
  }
  if (dir === "up" || dir === "down") {
    const cols = [0, 1, 2, 3].map((c) => n.map((r) => r[c]));
    const src = dir === "down" ? cols.map((c) => [...c].reverse()) : cols;
    apply(src);
    src.forEach((col, c) => {
      const col2 = dir === "down" ? [...col].reverse() : col;
      col2.forEach((v, r) => (n[r][c] = v));
    });
  }
  return { next: n, gained, moved };
}
function canMove(g: number[][]) {
  for (let r = 0; r < 4; r++)
    for (let c = 0; c < 4; c++) {
      if (!g[r][c]) return true;
      if (c < 3 && g[r][c] === g[r][c + 1]) return true;
      if (r < 3 && g[r][c] === g[r + 1][c]) return true;
    }
  return false;
}
function tileBg(v: number) {
  if (!v) return "var(--surface-2)";
  const step = Math.min(11, Math.log2(v));
  return `color-mix(in srgb, var(--accent) ${8 + step * 7}%, var(--surface-2))`;
}
function useSwipe(go: (d: Dir) => void) {
  const start = useRef({ x: 0, y: 0 });
  useEffect(() => {
    const down = (e: TouchEvent) => {
      start.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
    };
    const up = (e: TouchEvent) => {
      const dx = e.changedTouches[0].clientX - start.current.x;
      const dy = e.changedTouches[0].clientY - start.current.y;
      if (Math.abs(dx) < 24 && Math.abs(dy) < 24) return;
      if (Math.abs(dx) > Math.abs(dy)) go(dx > 0 ? "right" : "left");
      else go(dy > 0 ? "down" : "up");
    };
    window.addEventListener("touchstart", down, { passive: true });
    window.addEventListener("touchend", up, { passive: true });
    return () => {
      window.removeEventListener("touchstart", down);
      window.removeEventListener("touchend", up);
    };
  }, [go]);
}

const SHAPES = ["A", "B", "C", "D", "E", "F", "G", "H"];
function Memory() {
  const [cards, setCards] = useState(() => shuffle());
  const [moves, setMoves] = useState(0);
  const [lock, setLock] = useState(false);
  const [best, setBest] = useState<string | null>(null);
  useEffect(() => setBest(localStorage.getItem("fullk_mem_best")), []);
  function flip(i: number) {
    if (lock || cards[i].open || cards[i].done) return;
    const next = cards.map((c, idx) => (idx === i ? { ...c, open: true } : c));
    const open = next.filter((c) => c.open && !c.done);
    setCards(next);
    if (open.length < 2) return;
    setMoves((m) => m + 1);
    if (open[0].k === open[1].k) {
      setCards(next.map((c) => (c.open ? { ...c, done: true, open: false } : c)));
      const done = next.filter((c) => c.done || c.open).length;
      if (done === next.length) {
        const total = moves + 1;
        if (!best || total < Number(best)) {
          localStorage.setItem("fullk_mem_best", String(total));
          setBest(String(total));
        }
      }
    } else {
      setLock(true);
      setTimeout(() => {
        setCards((cur) => cur.map((c) => ({ ...c, open: false })));
        setLock(false);
      }, 500);
    }
  }
  const won = cards.every((c) => c.done);
  return (
    <div>
      <div className="mb-3 flex justify-between">
        <h2 className="font-display text-xl font-extrabold">Пары</h2>
        <div className="text-sm text-muted">
          Ходы <b className="text-fg">{moves}</b> · рекорд <b className="text-fg">{best || "—"}</b>
        </div>
      </div>
      <div className="mx-auto grid w-full max-w-sm grid-cols-4 gap-2">
        {cards.map((c, i) => (
          <button key={c.id} type="button" onClick={() => flip(i)} className="flex aspect-square items-center justify-center rounded-2xl border border-border text-lg font-extrabold" style={{ background: c.open || c.done ? "var(--accent)" : "var(--surface-2)", color: c.open || c.done ? "var(--accent-fg)" : "var(--muted)" }}>
            {c.open || c.done ? c.k : ""}
          </button>
        ))}
      </div>
      {won && <p className="mt-3 text-center font-semibold">Собрано за {moves} ходов</p>}
      <button type="button" className="mt-3 w-full rounded-xl border border-border py-3 font-semibold" onClick={() => { setCards(shuffle()); setMoves(0); }}>
        Новая игра
      </button>
    </div>
  );
}
function shuffle() {
  return [...SHAPES, ...SHAPES]
    .sort(() => Math.random() - 0.5)
    .map((k, id) => ({ id, k, open: false, done: false }));
}

function Ttt() {
  const [board, setBoard] = useState<(string | null)[]>(Array(9).fill(null));
  const [status, setStatus] = useState("Ваш ход");
  function reset() {
    setBoard(Array(9).fill(null));
    setStatus("Ваш ход");
  }
  function play(i: number) {
    if (board[i] || winner(board) || status !== "Ваш ход") return;
    const next = board.slice();
    next[i] = "X";
    const w = winner(next);
    if (w) {
      setBoard(next);
      setStatus(w === "draw" ? "Ничья" : "Вы выиграли");
      return;
    }
    const empty = next.map((v, idx) => (v ? -1 : idx)).filter((x) => x >= 0);
    let pick = empty.find((idx) => winner(mark(next, idx, "O")) === "O");
    if (pick === undefined) pick = empty.find((idx) => winner(mark(next, idx, "X")) === "X");
    if (pick === undefined) pick = empty[Math.floor(Math.random() * empty.length)];
    next[pick] = "O";
    const w2 = winner(next);
    setBoard(next);
    setStatus(w2 === "O" ? "Бот выиграл" : w2 === "draw" ? "Ничья" : "Ваш ход");
  }
  return (
    <div>
      <div className="mb-3 flex justify-between">
        <h2 className="font-display text-xl font-extrabold">Крестики</h2>
        <div className="text-sm font-semibold text-muted">{status}</div>
      </div>
      <div className="mx-auto grid w-full max-w-xs grid-cols-3 gap-2">
        {board.map((v, i) => (
          <button key={i} type="button" onClick={() => play(i)} className="flex aspect-square items-center justify-center rounded-2xl border border-border bg-surface text-3xl font-extrabold">
            {v}
          </button>
        ))}
      </div>
      <button type="button" className="mt-3 w-full rounded-xl border border-border py-3 font-semibold" onClick={reset}>
        Новая партия
      </button>
    </div>
  );
}
function mark(b: (string | null)[], i: number, v: string) {
  const n = b.slice();
  n[i] = v;
  return n;
}
function winner(b: (string | null)[]) {
  const lines = [
    [0, 1, 2],
    [3, 4, 5],
    [6, 7, 8],
    [0, 3, 6],
    [1, 4, 7],
    [2, 5, 8],
    [0, 4, 8],
    [2, 4, 6],
  ];
  for (const [a, c, d] of lines) if (b[a] && b[a] === b[c] && b[a] === b[d]) return b[a];
  return b.every(Boolean) ? "draw" : null;
}

function Snake() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const dir = useRef({ x: 1, y: 0 });
  const [score, setScore] = useState(0);
  const [dead, setDead] = useState(false);
  const tick = useRef(0);
  useEffect(() => {
    const c = canvas.current;
    if (!c) return;
    const ctx = c.getContext("2d");
    if (!ctx) return;
    const n = 16;
    let snake = [
      { x: 4, y: 8 },
      { x: 3, y: 8 },
      { x: 2, y: 8 },
    ];
    let food = { x: 10, y: 8 };
    let alive = true;
    const place = () => {
      do {
        food = { x: Math.floor(Math.random() * n), y: Math.floor(Math.random() * n) };
      } while (snake.some((s) => s.x === food.x && s.y === food.y));
    };
    const id = window.setInterval(() => {
      if (!alive) return;
      const head = { x: snake[0].x + dir.current.x, y: snake[0].y + dir.current.y };
      if (head.x < 0 || head.y < 0 || head.x >= n || head.y >= n || snake.some((s) => s.x === head.x && s.y === head.y)) {
        alive = false;
        setDead(true);
        return;
      }
      snake = [head, ...snake];
      if (head.x === food.x && head.y === food.y) {
        setScore(snake.length - 3);
        place();
      } else snake.pop();
      const w = c.width / n;
      ctx.clearRect(0, 0, c.width, c.height);
      ctx.fillStyle = getComputedStyle(document.documentElement).getPropertyValue("--surface").trim() || "#161c18";
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.fillStyle = getComputedStyle(document.documentElement).getPropertyValue("--accent").trim() || "#c6f04a";
      ctx.fillRect(food.x * w + 2, food.y * w + 2, w - 4, w - 4);
      ctx.fillStyle = getComputedStyle(document.documentElement).getPropertyValue("--fg").trim() || "#fff";
      snake.forEach((s, i) => ctx.fillRect(s.x * w + 1, s.y * w + 1, w - 2, w - 2 - (i === 0 ? 0 : 1)));
    }, 140);
    tick.current = id;
    return () => clearInterval(id);
  }, [dead === false ? 0 : 1]);
  function turn(x: number, y: number) {
    if (dir.current.x === -x && dir.current.y === -y) return;
    dir.current = { x, y };
  }
  return (
    <div>
      <div className="mb-3 flex justify-between">
        <h2 className="font-display text-xl font-extrabold">Змейка</h2>
        <div className="text-sm text-muted">Счёт {score}</div>
      </div>
      <canvas ref={canvas} width={320} height={320} className="mx-auto w-full max-w-sm rounded-3xl border border-border" />
      <div className="mx-auto mt-3 grid w-40 grid-cols-3 gap-2">
        <span />
        <button type="button" className="rounded-xl bg-surface-2 py-3 font-bold" onClick={() => turn(0, -1)}>↑</button>
        <span />
        <button type="button" className="rounded-xl bg-surface-2 py-3 font-bold" onClick={() => turn(-1, 0)}>←</button>
        <button type="button" className="rounded-xl bg-surface-2 py-3 font-bold" onClick={() => turn(0, 1)}>↓</button>
        <button type="button" className="rounded-xl bg-surface-2 py-3 font-bold" onClick={() => turn(1, 0)}>→</button>
      </div>
      {dead && (
        <button type="button" className="mt-3 w-full rounded-xl bg-accent py-3 font-bold text-accent-fg" onClick={() => { dir.current = { x: 1, y: 0 }; setScore(0); setDead(false); }}>
          Ещё раз
        </button>
      )}
    </div>
  );
}

function Mines() {
  const [board, setBoard] = useState(() => mineBoard());
  const [lost, setLost] = useState(false);
  const [won, setWon] = useState(false);
  function open(i: number) {
    if (lost || won || board[i].flag || board[i].open) return;
    if (board[i].mine) {
      setBoard(board.map((c) => ({ ...c, open: c.mine ? true : c.open })));
      setLost(true);
      return;
    }
    const next = board.map((c) => ({ ...c }));
    const flood = (idx: number) => {
      if (idx < 0 || idx >= 64 || next[idx].open || next[idx].mine) return;
      next[idx].open = true;
      if (next[idx].n === 0) {
        const r = Math.floor(idx / 8);
        const c = idx % 8;
        for (let dr = -1; dr <= 1; dr++)
          for (let dc = -1; dc <= 1; dc++) {
            if (!dr && !dc) continue;
            const rr = r + dr;
            const cc = c + dc;
            if (rr >= 0 && cc >= 0 && rr < 8 && cc < 8) flood(rr * 8 + cc);
          }
      }
    };
    flood(i);
    setBoard(next);
    if (next.every((c) => c.mine || c.open)) setWon(true);
  }
  function flag(i: number) {
    if (lost || won || board[i].open) return;
    setBoard(board.map((c, idx) => (idx === i ? { ...c, flag: !c.flag } : c)));
  }
  return (
    <div>
      <div className="mb-3 flex justify-between">
        <h2 className="font-display text-xl font-extrabold">Мины</h2>
        <div className="text-sm font-semibold text-muted">{lost ? "Взрыв" : won ? "Чисто" : "10 мин"}</div>
      </div>
      <div className="mx-auto grid w-full max-w-sm grid-cols-8 gap-1">
        {board.map((c, i) => (
          <button
            key={i}
            type="button"
            onClick={() => open(i)}
            onContextMenu={(e) => {
              e.preventDefault();
              flag(i);
            }}
            className="flex aspect-square items-center justify-center rounded-md text-xs font-bold"
            style={{ background: c.open ? "var(--surface)" : "var(--surface-2)", color: "var(--fg)" }}
          >
            {c.open ? (c.mine ? "•" : c.n || "") : c.flag ? "F" : ""}
          </button>
        ))}
      </div>
      <button type="button" className="mt-3 w-full rounded-xl border border-border py-3 font-semibold" onClick={() => { setBoard(mineBoard()); setLost(false); setWon(false); }}>
        Новая игра
      </button>
    </div>
  );
}
function mineBoard() {
  const mines = new Set<number>();
  while (mines.size < 10) mines.add(Math.floor(Math.random() * 64));
  return Array.from({ length: 64 }, (_, i) => {
    const r = Math.floor(i / 8);
    const c = i % 8;
    let n = 0;
    for (let dr = -1; dr <= 1; dr++)
      for (let dc = -1; dc <= 1; dc++) {
        const rr = r + dr;
        const cc = c + dc;
        if (rr >= 0 && cc >= 0 && rr < 8 && cc < 8 && mines.has(rr * 8 + cc)) n++;
      }
    return { mine: mines.has(i), n, open: false, flag: false };
  });
}
