/* ===== IMPOSTER ARENA — Full Game Engine ===== */

let G = {
  cat: 'naruto',
  mode: '1',
  diff: 'medium',
  timer: 120,
  players: [],
  imposters: [],
  secret: '',
  revealIdx: 0,
  turnIdx: 0,
  voteTarget: -1,
  sound: true,
  timerRef: null
};

/* --- Audio --- */
const AC = new (window.AudioContext || window.webkitAudioContext)();
function beep(type) {
  if (!G.sound) return;
  try {
    const o = AC.createOscillator(), g = AC.createGain();
    o.connect(g); g.connect(AC.destination);
    if (type === 'tap') { o.frequency.value = 660; o.type = 'sine'; }
    else if (type === 'win') { o.frequency.value = 523; o.type = 'triangle'; }
    else { o.frequency.value = 180; o.type = 'sawtooth'; }
    g.gain.setValueAtTime(0.12, AC.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, AC.currentTime + 0.35);
    o.start(); o.stop(AC.currentTime + 0.35);
  } catch(e) {}
}
function toggleSnd() {
  G.sound = !G.sound;
  document.getElementById('snd-btn').textContent = G.sound ? '🔊 Sound ON' : '🔇 Sound OFF';
  beep('tap');
}

/* --- Particles --- */
(function() {
  const c = document.getElementById('particles');
  for (let i = 0; i < 25; i++) {
    const d = document.createElement('div');
    d.className = 'dot';
    const s = Math.random() * 5 + 2;
    d.style.cssText = `width:${s}px;height:${s}px;left:${Math.random()*100}vw;animation-duration:${Math.random()*12+8}s;animation-delay:${Math.random()*8}s;`;
    c.appendChild(d);
  }
})();

/* --- Navigation --- */
function go(id) {
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  document.getElementById(id).classList.add('active');
  beep('tap');
}

/* --- Category --- */
function pickCat(c) {
  G.cat = c;
  document.querySelectorAll('.cat').forEach(el => el.classList.remove('picked'));
  document.querySelector('.cat.' + c).classList.add('picked');
  beep('tap');
}

/* --- Setup --- */
function goSetup() {
  document.getElementById('disp-cat').textContent = G.cat.toUpperCase();
  go('screen-setup');
}

function startMatch() {
  const raw = document.getElementById('inp-names').value;
  let names = raw.split(',').map(n => n.trim()).filter(n => n);
  names = [...new Set(names)];

  if (names.length < 3) return alert('Need at least 3 unique player names.');
  if (names.length > 15) return alert('Maximum 15 players.');

  G.mode = document.getElementById('sel-mode').value;
  G.diff = document.getElementById('sel-diff').value;
  G.timer = parseInt(document.getElementById('sel-timer').value) || 120;

  let impCount = G.mode === 'reverse' ? 1 : parseInt(G.mode);
  if (names.length <= impCount + 1) return alert('Too few players for this many imposters.');

  // Shuffle
  for (let i = names.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [names[i], names[j]] = [names[j], names[i]];
  }

  G.players = names.map(n => ({ name: n, role: 'crew', alive: true }));

  // Pick secret word
  const pool = GAME_DATABASE[G.cat][G.diff] || GAME_DATABASE[G.cat]['easy'];
  G.secret = pool[Math.floor(Math.random() * pool.length)];

  // Assign imposters
  G.imposters = [];
  const indices = G.players.map((_, i) => i);
  for (let i = indices.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [indices[i], indices[j]] = [indices[j], indices[i]];
  }
  for (let k = 0; k < impCount; k++) {
    G.imposters.push(indices[k]);
    G.players[indices[k]].role = 'imposter';
  }

  if (G.mode === 'reverse') {
    // Reverse: only ONE random crew member knows the secret, everyone else is "imposter"
    G.players.forEach(p => p.role = 'imposter');
    const crewIdx = indices[impCount];
    G.players[crewIdx].role = 'crew';
    G.imposters = indices.filter(i => i !== crewIdx);
  }

  G.revealIdx = 0;
  G.turnIdx = 0;
  G.voteTarget = -1;

  showReveal();
}

/* --- Role Reveal --- */
function showReveal() {
  const p = G.players[G.revealIdx];
  document.getElementById('rv-name').textContent = 'Pass to: ' + p.name;
  document.getElementById('rv-secret').innerHTML = '<p>Tap to see your role privately</p>';
  document.getElementById('rv-show').style.display = '';
  document.getElementById('rv-next').style.display = 'none';
  document.getElementById('rv-progress').textContent = `Player ${G.revealIdx + 1} of ${G.players.length}`;
  go('screen-reveal');
}

function showRole() {
  const p = G.players[G.revealIdx];
  const box = document.getElementById('rv-secret');
  beep('tap');

  if (p.role === 'imposter') {
    box.innerHTML = `
      <div>
        <h2 style="color:var(--red);font-size:2.2rem;">👹 IMPOSTER</h2>
        <p style="color:var(--muted);margin-top:10px;">You do NOT know the secret name.<br>Blend in and survive!</p>
        <p style="color:var(--gold);font-size:0.82rem;margin-top:8px;">Category hint: ${G.cat.toUpperCase()}</p>
      </div>`;
  } else {
    box.innerHTML = `
      <div>
        <p style="color:var(--muted);font-size:0.85rem;">Your secret person is:</p>
        <h2 style="color:var(--blue);font-size:1.8rem;margin-top:8px;">${G.secret}</h2>
        <p style="color:var(--muted);font-size:0.8rem;margin-top:8px;">Give clues without saying this name!</p>
      </div>`;
  }

  document.getElementById('rv-show').style.display = 'none';
  document.getElementById('rv-next').style.display = '';
}

function nextReveal() {
  beep('tap');
  G.revealIdx++;
  if (G.revealIdx < G.players.length) {
    showReveal();
  } else {
    startPlay();
  }
}

/* --- Gameplay --- */
function startPlay() {
  go('screen-play');
  renderTags();
  updateTurn();

  let t = G.timer;
  const el = document.getElementById('timer-display');
  el.textContent = t;
  clearInterval(G.timerRef);
  G.timerRef = setInterval(() => {
    t--;
    el.textContent = t;
    if (t <= 10) el.style.color = 'var(--red)';
    if (t <= 0) { clearInterval(G.timerRef); beep('lose'); }
  }, 1000);
}

function renderTags() {
  const c = document.getElementById('player-tags');
  c.innerHTML = G.players.map((p, i) => {
    let cls = 'ptag';
    if (i === G.turnIdx) cls += ' active';
    if (!p.alive) cls += ' eliminated';
    return `<span class="${cls}">${p.name}</span>`;
  }).join('');
}

function updateTurn() {
  document.getElementById('turn-name').textContent = G.players[G.turnIdx].name;
  renderTags();
}

function nextTurn() {
  beep('tap');
  G.turnIdx++;
  if (G.turnIdx >= G.players.length) G.turnIdx = 0;
  updateTurn();
}

/* --- Voting --- */
function goVote() {
  clearInterval(G.timerRef);
  beep('lose');
  go('screen-vote');
  G.voteTarget = -1;
  document.getElementById('vote-submit').style.display = 'none';

  const grid = document.getElementById('vote-grid');
  grid.innerHTML = '';
  G.players.forEach((p, i) => {
    if (!p.alive) return;
    const b = document.createElement('button');
    b.className = 'vbtn';
    b.textContent = p.name;
    b.onclick = () => {
      document.querySelectorAll('.vbtn').forEach(v => v.classList.remove('picked'));
      b.classList.add('picked');
      G.voteTarget = i;
      document.getElementById('vote-submit').style.display = '';
      beep('tap');
    };
    grid.appendChild(b);
  });
}

function tallyVotes() {
  if (G.voteTarget < 0) return;
  beep('tap');

  const suspected = G.voteTarget;
  const isImp = G.imposters.includes(suspected);

  go('screen-result');
  const title = document.getElementById('res-title');
  const body = document.getElementById('res-body');
  const guessBox = document.getElementById('guess-box');
  const actions = document.getElementById('res-actions');

  saveStat('total');

  if (isImp) {
    beep('win');
    title.textContent = '🎉 IMPOSTER CAUGHT!';
    title.style.color = 'var(--green)';
    body.innerHTML = `
      <p>You voted out <b>${G.players[suspected].name}</b> — they were an Imposter!</p>
      <p>The Imposter gets ONE chance to guess the secret name and steal victory.</p>
    `;
    guessBox.style.display = '';
    actions.style.display = 'none';
    document.getElementById('guess-input').value = '';
  } else {
    beep('lose');
    title.textContent = '👽 IMPOSTER ESCAPED!';
    title.style.color = 'var(--red)';
    const impNames = G.imposters.map(i => G.players[i].name).join(', ');
    body.innerHTML = `
      <p>You voted out <b>${G.players[suspected].name}</b> — they were innocent!</p>
      <p>The real Imposter(s): <b>${impNames}</b></p>
      <p style="margin-top:12px;">Secret name was: <b>${G.secret}</b></p>
    `;
    guessBox.style.display = 'none';
    actions.style.display = '';
    saveStat('imp');
    confetti();
  }
}

function finalGuess() {
  const guess = document.getElementById('guess-input').value.trim().toLowerCase();
  const real = G.secret.toLowerCase();
  const title = document.getElementById('res-title');
  const body = document.getElementById('res-body');
  const guessBox = document.getElementById('guess-box');
  const actions = document.getElementById('res-actions');

  guessBox.style.display = 'none';
  actions.style.display = '';

  if (guess && (guess === real || real.includes(guess) || guess.includes(real.split(' ')[0].toLowerCase()))) {
    beep('win');
    title.textContent = '🏆 IMPOSTER STEALS VICTORY!';
    title.style.color = 'var(--gold)';
    body.innerHTML = `
      <p>The Imposter correctly guessed: <b>${G.secret}</b></p>
      <p>Imposter wins the match!</p>
    `;
    saveStat('imp');
  } else {
    beep('win');
    title.textContent = '🛡️ CREW WINS!';
    title.style.color = 'var(--blue)';
    body.innerHTML = `
      <p>The Imposter's guess was wrong!</p>
      <p>Secret name was: <b>${G.secret}</b></p>
      <p>The Crew successfully defended the arena!</p>
    `;
    saveStat('crew');
  }
  confetti();
}

/* --- Stats --- */
function saveStat(key) {
  const k = 'ia_' + key;
  localStorage.setItem(k, (parseInt(localStorage.getItem(k) || '0') + 1).toString());
  loadStats();
}

function loadStats() {
  document.getElementById('s-total').textContent = localStorage.getItem('ia_total') || '0';
  document.getElementById('s-crew').textContent = localStorage.getItem('ia_crew') || '0';
  document.getElementById('s-imp').textContent = localStorage.getItem('ia_imp') || '0';
}

function resetAll() {
  if (confirm('Reset all scores?')) {
    localStorage.removeItem('ia_total');
    localStorage.removeItem('ia_crew');
    localStorage.removeItem('ia_imp');
    loadStats();
    beep('tap');
  }
}

/* --- Help Modal --- */
function showHelp() { document.getElementById('modal-help').style.display = 'flex'; beep('tap'); }
function closeHelp() { document.getElementById('modal-help').style.display = 'none'; beep('tap'); }

/* --- Confetti --- */
function confetti() {
  const cv = document.getElementById('confetti-canvas');
  const ctx = cv.getContext('2d');
  cv.width = window.innerWidth;
  cv.height = window.innerHeight;
  const pieces = Array.from({ length: 120 }, () => ({
    x: Math.random() * cv.width,
    y: Math.random() * -cv.height,
    r: Math.random() * 5 + 3,
    dx: (Math.random() - 0.5) * 4,
    dy: Math.random() * 3 + 2,
    color: `hsl(${Math.random() * 360},90%,55%)`
  }));
  let frame = 0;
  function draw() {
    ctx.clearRect(0, 0, cv.width, cv.height);
    pieces.forEach(p => {
      p.x += p.dx; p.y += p.dy; p.dy += 0.04;
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x, p.y, p.r, p.r * 1.5);
    });
    frame++;
    if (frame < 200) requestAnimationFrame(draw);
    else ctx.clearRect(0, 0, cv.width, cv.height);
  }
  draw();
}

/* --- Init --- */
loadStats();
pickCat('naruto');
