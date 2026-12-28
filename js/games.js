(function(){
'use strict';

const $ = id => document.getElementById(id);
const gameState = { current: null, timers: [] };

function clearTimers(){
  gameState.timers.forEach(t => clearInterval(t));
  gameState.timers = [];
}

function showPanel(name){
  clearTimers();
  ['panel2048','panelMemory','panelTtt','panelSnake','panelFlappy','panelReaction','panelLights'].forEach(id=>{
    const el = $(id);
    if (el) el.classList.toggle('hidden', id !== name);
  });
  gameState.current = name;
}

/* ============================================================
   2048
   ============================================================ */
const G_SIZE = 4;
let G = Array.from({length:G_SIZE},()=>Array(G_SIZE).fill(0));
let G_BEST = Number(localStorage.getItem('fullk_2048_best') || 0);
let G_SCORE = 0, G_OVER = false;
const G_ICONS = {2:'🎄',4:'🎁',8:'⛄',16:'❄️',32:'🎅',64:'🦌',128:'🎆',256:'🏆',512:'✨',1024:'🌟',2048:'👑'};

function init2048(){
  if (!$('board')) return;
  $('bestScore').textContent = G_BEST;
  if (!G.flat().some(v=>v)) newGame2048();
  renderBoard2048();
}
function newGame2048(){
  G = Array.from({length:G_SIZE},()=>Array(G_SIZE).fill(0));
  G_SCORE = 0; G_OVER = false;
  $('gameOver').classList.add('hidden');
  addTile2048(); addTile2048();
  renderBoard2048();
  updateScore2048();
}
function addTile2048(){
  const empty = [];
  for (let r=0;r<G_SIZE;r++) for (let c=0;c<G_SIZE;c++) if (!G[r][c]) empty.push([r,c]);
  if (!empty.length) return;
  const [r,c] = empty[Math.floor(Math.random()*empty.length)];
  G[r][c] = Math.random() < 0.9 ? 2 : 4;
}
function renderBoard2048(){
  const b = $('board'); if (!b) return;
  if (b.children.length !== G_SIZE*G_SIZE) {
    b.innerHTML = '';
    for (let i=0;i<G_SIZE*G_SIZE;i++){ const d=document.createElement('div'); d.className='tile'; b.appendChild(d); }
  }
  let i = 0;
  for (let r=0;r<G_SIZE;r++) for (let c=0;c<G_SIZE;c++){
    const v = G[r][c];
    const d = b.children[i++];
    d.className = 'tile' + (v ? ' v'+Math.min(v,2048) : '') + (v && d.dataset.v !== String(v) ? ' pop' : '');
    if (d.dataset.v !== String(v)) d.textContent = v ? (G_ICONS[v] || v) : '';
    d.dataset.v = String(v);
  }
}
function updateScore2048(){
  const f = $('finalScore'); if (f) f.textContent = G_SCORE;
  if (G_SCORE > G_BEST){ G_BEST = G_SCORE; localStorage.setItem('fullk_2048_best', G_BEST); const bs=$('bestScore'); if (bs) bs.textContent = G_BEST; }
}
function slide2048(row){
  let a = row.filter(v=>v);
  for (let i=0;i<a.length-1;i++){ if (a[i]===a[i+1]){ a[i]*=2; G_SCORE += a[i]; a[i+1]=0; } }
  a = a.filter(v=>v);
  while (a.length < G_SIZE) a.push(0);
  return a;
}
function move2048(dir){
  if (G_OVER) return;
  let moved = false;
  if (dir==='left'){ for(let r=0;r<G_SIZE;r++){ const old=[...G[r]]; G[r]=slide2048(G[r]); if (String(old)!==String(G[r])) moved=true; } }
  if (dir==='right'){ for(let r=0;r<G_SIZE;r++){ const old=[...G[r]]; G[r]=slide2048([...G[r]].reverse()).reverse(); if (String(old)!==String(G[r])) moved=true; } }
  if (dir==='up'){ for(let c=0;c<G_SIZE;c++){ const old=G.map(r=>r[c]); const n=slide2048(old); n.forEach((v,r)=>G[r][c]=v); if (String(old)!==String(n)) moved=true; } }
  if (dir==='down'){ for(let c=0;c<G_SIZE;c++){ const old=G.map(r=>r[c]); const n=slide2048([...old].reverse()).reverse(); n.forEach((v,r)=>G[r][c]=v); if (String(old)!==String(n)) moved=true; } }
  if (moved){ addTile2048(); renderBoard2048(); updateScore2048(); if (!canMove2048()){ G_OVER=true; const go=$('gameOver'); if (go) go.classList.remove('hidden'); } }
}
function canMove2048(){
  for (let r=0;r<G_SIZE;r++) for (let c=0;c<G_SIZE;c++){
    if (!G[r][c]) return true;
    if (c<G_SIZE-1 && G[r][c]===G[r][c+1]) return true;
    if (r<G_SIZE-1 && G[r][c]===G[r+1][c]) return true;
  }
  return false;
}

/* ============================================================
   ПАМЯТЬ
   ============================================================ */
let memCards = [], memFirst = null, memLock = false, memMoves = 0, memFound = 0;
const MEM_EMOJI = ['🎄','🎁','⛄','❄️','🎅','🦌','🎆','🏆'];

function initMemory(){
  const board = $('memBoard'); if (!board) return;
  const best = localStorage.getItem('fullk_mem_best');
  if ($('memBest')) $('memBest').textContent = best ? best : '—';
  newMemory();
}
function newMemory(){
  const board = $('memBoard'); if (!board) return;
  memFirst = null; memLock = false; memMoves = 0; memFound = 0;
  const cards = [...MEM_EMOJI, ...MEM_EMOJI].sort(()=>Math.random()-0.5);
  memCards = cards;
  board.innerHTML = '';
  cards.forEach((em, idx)=>{
    const c = document.createElement('button');
    c.className = 'mem-card'; c.type = 'button';
    c.innerHTML = `<span class="mem-front">?</span><span class="mem-back">${em}</span>`;
    c.dataset.idx = idx;
    c.dataset.em = em;
    c.onclick = ()=> onMemClick(c);
    board.appendChild(c);
  });
  if ($('memMoves')) $('memMoves').textContent = '0';
  const over = $('memOver'); if (over) over.classList.add('hidden');
}
function onMemClick(card){
  if (memLock || card.classList.contains('open') || card.classList.contains('done')) return;
  card.classList.add('open');
  if (!memFirst){ memFirst = card; return; }
  memMoves++; const mm=$('memMoves'); if (mm) mm.textContent = String(memMoves);
  if (memFirst.dataset.em === card.dataset.em){
    memFirst.classList.add('done'); card.classList.add('done');
    memFirst = null; memFound++;
    if (memFound === MEM_EMOJI.length) finishMemory();
  } else {
    memLock = true;
    setTimeout(()=>{ memFirst.classList.remove('open'); card.classList.remove('open'); memFirst=null; memLock=false; }, 650);
  }
}
function finishMemory(){
  const best = Number(localStorage.getItem('fullk_mem_best') || 0);
  if (!best || memMoves < best){ localStorage.setItem('fullk_mem_best', memMoves); const mb=$('memBest'); if (mb) mb.textContent = memMoves; }
  const over = $('memOver'); if (over) over.classList.remove('hidden');
  const mf = $('memFinal'); if (mf) mf.textContent = memMoves;
}

/* ============================================================
   КРЕСТИКИ-НОЛИКИ
   ============================================================ */
let tttBoard = Array(9).fill('');
let tttLock = false;

function initTtt(){
  const b = $('tttBoard'); if (!b) return;
  newTtt();
}
function newTtt(){
  tttBoard = Array(9).fill('');
  tttLock = false;
  const b = $('tttBoard'); if (!b) return;
  b.innerHTML = '';
  for (let i=0;i<9;i++){
    const c = document.createElement('button');
    c.className = 'ttt-cell'; c.type='button'; c.dataset.i = i;
    c.onclick = ()=> onTttClick(i, c);
    b.appendChild(c);
  }
  const st = $('tttStatus'); if (st) st.textContent = 'Твой ход · X';
}
function onTttClick(i, el){
  if (tttLock || tttBoard[i]) return;
  tttBoard[i] = 'X'; el.textContent = 'X'; el.classList.add('filled');
  if (checkTtt('X')) return endTtt('Ты выиграл! 🎉');
  if (tttBoard.every(v=>v)) return endTtt('Ничья');
  tttLock = true;
  setTimeout(()=>{ botTtt(); tttLock = false; }, 350);
}
function botTtt(){
  const empty = tttBoard.map((v,i)=>v?null:i).filter(i=>i!==null);
  if (!empty.length) return;
  // если бот может выиграть — выигрывает
  let move = findTtt('O');
  if (move === null) move = findTtt('X');
  if (move === null) move = empty[Math.floor(Math.random()*empty.length)];
  tttBoard[move] = 'O';
  const cells = document.querySelectorAll('#tttBoard .ttt-cell');
  const el = cells[move]; if (el){ el.textContent='O'; el.classList.add('filled'); }
  if (checkTtt('O')) return endTtt('Бот выиграл');
  if (tttBoard.every(v=>v)) return endTtt('Ничья');
  const st = $('tttStatus'); if (st) st.textContent = 'Твой ход · X';
}
function findTtt(mark){
  const wins = [[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]];
  for (const w of wins){
    const vals = w.map(i=>tttBoard[i]);
    const cnt = vals.filter(v=>v===mark).length;
    if (cnt===2 && vals.includes('')){
      const idx = w[vals.indexOf('')];
      return idx;
    }
  }
  return null;
}
function checkTtt(mark){
  const wins = [[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]];
  return wins.some(w=>w.every(i=>tttBoard[i]===mark));
}
function endTtt(msg){
  tttLock = true;
  const st = $('tttStatus'); if (st) st.textContent = msg;
}

/* ============================================================
   ЗМЕЙКА
   ============================================================ */
let snakeState = null;
function initSnake(){
  const board = $('snakeBoard'); if (!board) return;
  startSnake();
}
function startSnake(){
  const board = $('snakeBoard'); if (!board) return;
  const N = 14;
  board.innerHTML = '';
  for (let i=0;i<N*N;i++){ const c=document.createElement('div'); c.className='snake-cell'; board.appendChild(c); }
  const cells = [...board.children];
  let body = [{x:5,y:5}], dir = {x:1,y:0}, food = {x:9,y:5}, score = 0;
  let timer = null;
  const best = Number(localStorage.getItem('fullk_snake_best')||0);
  if ($('snakeBest')) $('snakeBest').textContent = best || 0;
  if ($('snakeScore')) $('snakeScore').textContent = 0;

  function draw(){
    cells.forEach(c=>c.className='snake-cell');
    body.forEach((p,i)=>{ const idx=p.y*N+p.x; if (cells[idx]) cells[idx].className='snake-cell '+(i===0?'head':'body'); });
    const fi = food.y*N+food.x; if (cells[fi]) cells[fi].className='snake-cell food';
  }
  function step(){
    const head = {x: body[0].x + dir.x, y: body[0].y + dir.y};
    if (head.x<0 || head.y<0 || head.x>=N || head.y>=N || body.some(p=>p.x===head.x && p.y===head.y)){
      clearInterval(timer);
      const bestNow = Number(localStorage.getItem('fullk_snake_best')||0);
      if (score > bestNow) localStorage.setItem('fullk_snake_best', score);
      if ($('snakeScore')) $('snakeScore').textContent = score;
      return;
    }
    body.unshift(head);
    if (head.x===food.x && head.y===food.y){
      score++;
      if ($('snakeScore')) $('snakeScore').textContent = score;
      do { food = {x:Math.floor(Math.random()*N), y:Math.floor(Math.random()*N)}; } while (body.some(p=>p.x===food.x && p.y===food.y));
    } else body.pop();
    draw();
  }
  draw();
  timer = setInterval(step, 140);
  gameState.timers.push(timer);

  function setDir(x,y){ if (dir.x===-x && dir.y===-y) return; dir={x,y}; }
  let tx=0, ty=0;
  board.ontouchstart = e=>{ tx=e.touches[0].clientX; ty=e.touches[0].clientY; };
  board.ontouchend = e=>{
    const dx=e.changedTouches[0].clientX-tx, dy=e.changedTouches[0].clientY-ty;
    if (Math.abs(dx)<20 && Math.abs(dy)<20) return;
    if (Math.abs(dx) > Math.abs(dy)) setDir(dx>0?1:-1, 0); else setDir(0, dy>0?1:-1);
  };
  const onKey = e=>{
    if (gameState.current !== 'panelSnake') return;
    if (e.key==='ArrowLeft') setDir(-1,0);
    if (e.key==='ArrowRight') setDir(1,0);
    if (e.key==='ArrowUp') setDir(0,-1);
    if (e.key==='ArrowDown') setDir(0,1);
  };
  document.addEventListener('keydown', onKey);
  gameState.timers.push(setTimeout(()=>document.removeEventListener('keydown', onKey), 120000));
}

/* ============================================================
   FLAPPY
   ============================================================ */
function initFlappy(){
  const cv = $('flappyCanvas'); if (!cv) return;
  startFlappy();
}
function startFlappy(){
  const cv = $('flappyCanvas'); if (!cv) return;
  const ctx = cv.getContext('2d');
  const W = cv.width, H = cv.height;
  let bird = {x: 80, y: H/2, vy: 0, r: 14};
  let pipes = [];
  let score = 0;
  let running = true;
  let frame = 0;
  const best = Number(localStorage.getItem('fullk_flappy_best')||0);
  if ($('flappyBest')) $('flappyBest').textContent = best || 0;
  if ($('flappyScore')) $('flappyScore').textContent = 0;

  function reset(){
    bird = {x:80, y:H/2, vy:0, r:14};
    pipes = []; score = 0; running = true; frame = 0;
    if ($('flappyScore')) $('flappyScore').textContent = 0;
  }
  function flap(){ if (!running) { reset(); return; } bird.vy = -7; }
  cv.onclick = flap;
  cv.ontouchstart = e=>{ e.preventDefault(); flap(); };

  const gap = 110, pipeW = 60, speed = 2.4;

  function loop(){
    if (!running) return;
    frame++;
    bird.vy += 0.45;
    bird.y += bird.vy;

    if (frame % 90 === 0) {
      const topH = 80 + Math.random() * (H - gap - 160);
      pipes.push({x: W, top: topH});
    }
    pipes.forEach(p=>p.x -= speed);
    pipes = pipes.filter(p=>p.x + pipeW > 0);

    // столкновения
    if (bird.y + bird.r > H || bird.y - bird.r < 0){ running = false; }
    for (const p of pipes){
      if (bird.x + bird.r > p.x && bird.x - bird.r < p.x + pipeW){
        if (bird.y - bird.r < p.top || bird.y + bird.r > p.top + gap){
          running = false;
        }
      }
      if (!p.passed && p.x + pipeW < bird.x){
        p.passed = true; score++;
        if ($('flappyScore')) $('flappyScore').textContent = score;
      }
    }

    // отрисовка
    ctx.clearRect(0,0,W,H);
    ctx.fillStyle = '#101712'; ctx.fillRect(0,0,W,H);
    // трубы
    ctx.fillStyle = '#d4ff33';
    pipes.forEach(p=>{
      ctx.fillRect(p.x, 0, pipeW, p.top);
      ctx.fillRect(p.x, p.top + gap, pipeW, H - (p.top + gap));
    });
    // птица
    ctx.fillStyle = '#f2f7f1';
    ctx.beginPath(); ctx.arc(bird.x, bird.y, bird.r, 0, Math.PI*2); ctx.fill();

    if (!running){
      const bestNow = Number(localStorage.getItem('fullk_flappy_best')||0);
      if (score > bestNow) localStorage.setItem('fullk_flappy_best', score);
      if ($('flappyBest')) $('flappyBest').textContent = Math.max(score, bestNow);
      ctx.fillStyle = 'rgba(7,10,8,.75)'; ctx.fillRect(0,0,W,H);
      ctx.fillStyle = '#d4ff33'; ctx.font = 'bold 22px sans-serif'; ctx.textAlign='center';
      ctx.fillText('Игра окончена', W/2, H/2 - 10);
      ctx.fillStyle = '#f2f7f1'; ctx.font = '15px sans-serif';
      ctx.fillText('Тапни, чтобы сыграть снова', W/2, H/2 + 18);
      return;
    }
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);
}

/* ============================================================
   РЕАКЦИЯ
   ============================================================ */
let reactionState = null;
function initReaction(){
  const box = $('reactionBox'); if (!box) return;
  startReaction();
}
function startReaction(){
  const box = $('reactionBox'); if (!box) return;
  const best = Number(localStorage.getItem('fullk_reaction_best')||0);
  if ($('reactionBest')) $('reactionBest').textContent = best || '—';
  if ($('reactionMs')) $('reactionMs').textContent = '—';
  box.className = 'reaction-box wait';
  box.textContent = 'Ждите зелёный...';
  if (reactionState) clearTimeout(reactionState);
  reactionState = setTimeout(()=>{
    box.className = 'reaction-box go';
    box.textContent = 'Жми!';
    const start = performance.now();
    box.onclick = ()=>{
      const diff = Math.round(performance.now() - start);
      if ($('reactionMs')) $('reactionMs').textContent = diff + ' мс';
      const bestNow = Number(localStorage.getItem('fullk_reaction_best')||0);
      if (!bestNow || diff < bestNow){ localStorage.setItem('fullk_reaction_best', diff); if ($('reactionBest')) $('reactionBest').textContent = diff; }
      box.className = 'reaction-box wait';
      box.textContent = 'Ещё раз?';
      box.onclick = startReaction;
    };
  }, 1200 + Math.random()*1800);
  box.onclick = ()=>{
    if (box.className.includes('wait')){ box.textContent = 'Рано! Тапни ещё раз'; }
  };
}

/* ============================================================
   LIGHTS OUT
   ============================================================ */
let loBoard = [], loMoves = 0;
function initLights(){
  const b = $('lightsBoard'); if (!b) return;
  newLights();
}
function newLights(){
  const N = 5;
  loBoard = Array.from({length:N},()=>Array(N).fill(0));
  loMoves = 0;
  if ($('lightsMoves')) $('lightsMoves').textContent = '0';
  const best = Number(localStorage.getItem('fullk_lights_best')||0);
  if ($('lightsBest')) $('lightsBest').textContent = best || '—';
  // случайное поле
  for (let i=0;i<8;i++){
    const r = Math.floor(Math.random()*N), c = Math.floor(Math.random()*N);
    toggleLights(r,c,true);
  }
  renderLights();
}
function toggleLights(r,c,silent){
  const N = 5;
  [[0,0],[1,0],[-1,0],[0,1],[0,-1]].forEach(([dr,dc])=>{
    const nr=r+dr, nc=c+dc;
    if (nr>=0&&nr<N&&nc>=0&&nc<N) loBoard[nr][nc] = loBoard[nr][nc] ? 0 : 1;
  });
  if (!silent){ loMoves++; if ($('lightsMoves')) $('lightsMoves').textContent = loMoves; }
}
function renderLights(){
  const b = $('lightsBoard'); if (!b) return;
  b.innerHTML = '';
  for (let r=0;r<5;r++) for (let c=0;c<5;c++){
    const btn = document.createElement('button');
    btn.className = 'lights-cell' + (loBoard[r][c] ? ' on' : '');
    btn.type='button';
    btn.onclick = ()=>{ toggleLights(r,c,false); renderLights(); checkLightsWin(); };
    b.appendChild(btn);
  }
}
function checkLightsWin(){
  if (loBoard.every(row=>row.every(v=>v===0))){
    const best = Number(localStorage.getItem('fullk_lights_best')||0);
    if (!best || loMoves < best){ localStorage.setItem('fullk_lights_best', loMoves); if ($('lightsBest')) $('lightsBest').textContent = loMoves; }
    setTimeout(()=>alert('Победа! Ходов: ' + loMoves), 100);
  }
}

/* ============================================================
   ОБЩИЙ ОБРАБОТЧИК КАРТОЧЕК ИГР
   ============================================================ */
function bindGameCards(){
  document.querySelectorAll('.game-card').forEach(card=>{
    card.onclick = ()=>{
      const game = card.dataset.game;
      const picker = $('gamePicker'); if (picker) picker.classList.add('hidden');
      if (game === '2048'){ showPanel('panel2048'); init2048(); }
      else if (game === 'memory'){ showPanel('panelMemory'); initMemory(); }
      else if (game === 'ttt'){ showPanel('panelTtt'); initTtt(); }
      else if (game === 'snake'){ showPanel('panelSnake'); initSnake(); }
      else if (game === 'flappy'){ showPanel('panelFlappy'); initFlappy(); }
      else if (game === 'reaction'){ showPanel('panelReaction'); initReaction(); }
      else if (game === 'lights'){ showPanel('panelLights'); initLights(); }
    };
  });
  document.querySelectorAll('[data-back]').forEach(btn=>{
    btn.onclick = ()=>{
      clearTimers();
      ['panel2048','panelMemory','panelTtt','panelSnake','panelFlappy','panelReaction','panelLights'].forEach(id=>{ const el=$(id); if (el) el.classList.add('hidden'); });
      const picker = $('gamePicker'); if (picker) picker.classList.remove('hidden');
      gameState.current = null;
    };
  });
}

/* 2048 touch / keys */
if ($('board')){
  let tx=0, ty=0;
  $('board').addEventListener('touchstart', e=>{ tx=e.touches[0].clientX; ty=e.touches[0].clientY; }, {passive:true});
  $('board').addEventListener('touchend', e=>{
    if (gameState.current !== 'panel2048') return;
    const dx=e.changedTouches[0].clientX-tx, dy=e.changedTouches[0].clientY-ty;
    if (Math.abs(dx)<30 && Math.abs(dy)<30) return;
    if (Math.abs(dx) > Math.abs(dy)) move2048(dx>0?'right':'left'); else move2048(dy>0?'down':'up');
  }, {passive:true});
  document.addEventListener('keydown', e=>{
    if (gameState.current !== 'panel2048') return;
    if (e.key==='ArrowLeft') move2048('left');
    if (e.key==='ArrowRight') move2048('right');
    if (e.key==='ArrowUp') move2048('up');
    if (e.key==='ArrowDown') move2048('down');
  });
}

/* Кнопки внутри панелей */
document.addEventListener('DOMContentLoaded', ()=>{
  bindGameCards();
  const n2048 = $('newGameBtn'); if (n2048) n2048.onclick = newGame2048;
  const r2048 = $('restartBtn'); if (r2048) r2048.onclick = newGame2048;

  const memNew = $('memNew'); if (memNew) memNew.onclick = newMemory;
  const memRestart = $('memRestart'); if (memRestart) memRestart.onclick = newMemory;

  const tttNew = $('tttNew'); if (tttNew) tttNew.onclick = newTtt;

  const snakeNew = $('snakeNew'); if (snakeNew) snakeNew.onclick = startSnake;
  const flappyNew = $('flappyNew'); if (flappyNew) flappyNew.onclick = startFlappy;
  const reactionNew = $('reactionNew'); if (reactionNew) reactionNew.onclick = startReaction;
  const lightsNew = $('lightsNew'); if (lightsNew) lightsNew.onclick = newLights;

  // share
  const shareGame = (text)=>{
    const url = location.origin;
    if (navigator.share){ navigator.share({title:'FULLK', text, url}).catch(()=>{}); }
    else { navigator.clipboard.writeText(text + '\n' + url).then(()=>alert('Скопировано')).catch(()=>{}); }
  };
  const s1 = $('shareScoreBtn'); if (s1) s1.onclick = ()=>shareGame('Мой рекорд в Снежном 2048: ' + G_BEST);
  const s2 = $('shareScoreBtn2'); if (s2) s2.onclick = ()=>shareGame('Мой рекорд в Снежном 2048: ' + G_BEST);
});
})();
