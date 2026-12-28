/* IMPOSTER ARENA — Multi-Phone Edition (PeerJS WebRTC) */

const PEER_PREFIX = 'imposter-arena-v1-';

let G = {
  cat:'naruto', mode:'1', diff:'medium', timer:120,
  players:[], imposters:[], secret:'',
  sound:true, timerRef:null,
  isHost:false, myIndex:-1, roomCode:'',
  votes:{}, voteCount:0, caughtIndex:-1
};

let peer = null;
let conns = [];      // host: connections to all clients
let hostConn = null; // client: connection to host

/* ============ AUDIO ============ */
const AC = new (window.AudioContext||window.webkitAudioContext)();
function beep(t){
  if(!G.sound) return;
  try{
    const o=AC.createOscillator(), g=AC.createGain();
    o.connect(g); g.connect(AC.destination);
    if(t==='tap'){o.frequency.value=660;o.type='sine';}
    else if(t==='win'){o.frequency.value=523;o.type='triangle';}
    else if(t==='join'){o.frequency.value=880;o.type='sine';}
    else{o.frequency.value=180;o.type='sawtooth';}
    g.gain.setValueAtTime(0.12,AC.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001,AC.currentTime+0.35);
    o.start(); o.stop(AC.currentTime+0.35);
  }catch(e){}
}
function toggleSnd(){
  G.sound=!G.sound;
  document.getElementById('snd-btn').textContent=G.sound?'🔊 Sound ON':'🔇 Sound OFF';
  beep('tap');
}

/* ============ PARTICLES ============ */
(function(){
  const c=document.getElementById('particles');
  for(let i=0;i<25;i++){
    const d=document.createElement('div'); d.className='dot';
    const s=Math.random()*5+2;
    d.style.cssText=`width:${s}px;height:${s}px;left:${Math.random()*100}vw;animation-duration:${Math.random()*12+8}s;animation-delay:${Math.random()*8}s;background:${['#8b5cf6','#3b82f6','#f97316','#eab308'][i%4]};`;
    c.appendChild(d);
  }
})();

/* ============ NAVIGATION ============ */
function go(id){
  document.querySelectorAll('.screen').forEach(s=>s.classList.remove('active'));
  document.getElementById(id).classList.add('active');
}

/* ============ ROOM CODE ============ */
function genCode(){
  const L='ABCDEFGHJKMNPQRSTUVWXYZ';
  let c='';
  for(let i=0;i<4;i++) c+=L[Math.floor(Math.random()*L.length)];
  return c;
}

/* ============ HOST ============ */
function hostGame(){
  const name=document.getElementById('host-name').value.trim();
  if(!name) return alert('Enter your name.');

  G.cat=document.getElementById('sel-cat').value;
  G.mode=document.getElementById('sel-mode').value;
  G.diff=document.getElementById('sel-diff').value;
  G.timer=parseInt(document.getElementById('sel-timer').value)||120;
  G.isHost=true;
  G.myIndex=0;
  G.roomCode=genCode();
  G.players=[{name, role:'crew', conn:null}];
  conns=[];

  peer=new Peer(PEER_PREFIX+G.roomCode);

  peer.on('open',()=>{
    document.getElementById('lobby-code').textContent=G.roomCode;
    document.getElementById('btn-start').style.display='block';
    document.getElementById('lobby-wait').style.display='none';
    renderLobby();
    go('screen-lobby');
    beep('join');
  });

  peer.on('connection',conn=>{
    conn.on('data',data=>{
      if(data.type==='join'){
        // duplicate name check
        if(G.players.some(p=>p.name.toLowerCase()===data.name.toLowerCase())){
          conn.send({type:'error',msg:'Name already taken. Pick another.'});
          return;
        }
        if(G.players.length>=15){
          conn.send({type:'error',msg:'Room is full (15 players).'});
          return;
        }
        G.players.push({name:data.name, role:'crew', conn});
        conns.push(conn);
        conn.send({type:'joined', index:G.players.length-1, code:G.roomCode});
        broadcastLobby();
        beep('join');
      }
      else if(data.type==='vote'){
        const idx=conns.indexOf(conn)+1;
        G.votes[idx]=data.target;
        G.voteCount++;
        updateVoteProgress();
        if(G.voteCount>=G.players.length) tallyVotes();
      }
      else if(data.type==='finalGuess'){
        checkFinalGuess(data.guess);
      }
    });
    conn.on('close',()=>{
      const idx=conns.indexOf(conn)+1;
      if(idx>0 && idx<G.players.length){
        G.players.splice(idx,1);
        conns.splice(idx-1,1);
        broadcastLobby();
      }
    });
  });

  peer.on('error',err=>{
    alert('Connection error: '+err.type+'. Try again.');
  });
}

function broadcastLobby(){
  const names=G.players.map((p,i)=>({name:p.name, isHost:i===0}));
  broadcast({type:'lobby', players:names});
  renderLobby();
}

function renderLobby(){
  document.getElementById('lobby-count').textContent=G.players.length;
  const c=document.getElementById('lobby-players');
  c.innerHTML=G.players.map((p,i)=>{
    let cls='ptag';
    if(i===G.myIndex) cls+=' me';
    if(i===0) cls+=' host';
    return `<span class="${cls}">${i===0?'👑 ':''}${p.name}${i===G.myIndex?' (You)':''}</span>`;
  }).join('');
}

/* ============ JOIN (CLIENT) ============ */
function joinGame(){
  const name=document.getElementById('join-name').value.trim();
  const code=document.getElementById('join-code').value.trim().toUpperCase();
  const status=document.getElementById('join-status');
  if(!name) return alert('Enter your name.');
  if(code.length!==4) return alert('Enter the 4-letter Room Code.');

  G.isHost=false;
  status.textContent='Connecting...';

  peer=new Peer();
  peer.on('open',()=>{
    hostConn=peer.connect(PEER_PREFIX+code);
    hostConn.on('open',()=>{
      hostConn.send({type:'join', name});
      status.textContent='Joined! Waiting for host...';
    });
    hostConn.on('data',data=>{
      if(data.type==='error'){ status.textContent=data.msg; }
      else if(data.type==='joined'){
        G.myIndex=data.index; G.roomCode=data.code;
        document.getElementById('lobby-code').textContent=G.roomCode;
        document.getElementById('btn-start').style.display='none';
        document.getElementById('lobby-wait').style.display='block';
        go('screen-lobby');
        beep('join');
      }
      else handleHostMessage(data);
    });
    hostConn.on('close',()=>{
      alert('Disconnected from host.');
      leaveGame();
    });
  });
  peer.on('error',err=>{
    if(err.type==='peer-unavailable') status.textContent='Room not found. Check the code.';
    else status.textContent='Connection error. Try again.';
  });
}

/* ============ SHARED MESSAGING ============ */
function broadcast(msg){
  conns.forEach(c=>{ if(c.open) c.send(msg); });
}

function handleHostMessage(data){
  if(data.type==='lobby'){
    G.players=data.players.map(p=>({name:p.name}));
    renderLobby();
  }
  else if(data.type==='role'){
    showMyRole(data);
  }
  else if(data.type==='discussion'){
    startDiscussionClient(data.players, data.timer);
  }
  else if(data.type==='voteStart'){
    showVoteScreen(data.players);
  }
  else if(data.type==='result'){
    showResult(data);
  }
  else if(data.type==='finalResult'){
    showFinalResult(data);
  }
}

/* ============ START MATCH (HOST) ============ */
function startMatch(){
  if(G.players.length<3) return alert('Need at least 3 players in the lobby.');

  let impCount=G.mode==='reverse'?1:parseInt(G.mode);
  if(G.players.length<=impCount+1) return alert('Too few players for this many imposters.');

  const pool=GAME_DATABASE[G.cat][G.diff]||GAME_DATABASE[G.cat]['easy'];
  G.secret=pool[Math.floor(Math.random()*pool.length)];

  // shuffle role assignment
  const idx=G.players.map((_,i)=>i);
  for(let i=idx.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[idx[i],idx[j]]=[idx[j],idx[i]];}

  G.players.forEach(p=>p.role='crew');
  G.imposters=[];

  if(G.mode==='reverse'){
    // only idx[0] is crew (knows secret), everyone else is imposter
    G.players.forEach(p=>p.role='imposter');
    G.players[idx[0]].role='crew';
    G.imposters=idx.slice(1);
  } else {
    for(let k=0;k<impCount;k++){
      G.imposters.push(idx[k]);
      G.players[idx[k]].role='imposter';
    }
  }

  // send each client their private role
  G.players.forEach((p,i)=>{
    if(i===0) return; // host
    const msg={type:'role', role:p.role, cat:G.cat};
    if(p.role==='crew') msg.secret=G.secret;
    if(p.conn && p.conn.open) p.conn.send(msg);
  });

  // show host's own role
  showMyRole({type:'role', role:G.players[0].role, secret:G.players[0].role==='crew'?G.secret:undefined, cat:G.cat});
  beep('win');
}

/* ============ ROLE DISPLAY (ALL PHONES) ============ */
function showMyRole(data){
  G.myRole=data.role;
  G.mySecret=data.secret;
  const box=document.getElementById('my-role-box');

  if(data.role==='imposter'){
    box.innerHTML=`<div>
      <h2 style="color:var(--red);font-size:2.2rem">👹 IMPOSTER</h2>
      <p style="color:var(--muted);margin-top:10px">You do NOT know the secret name.<br>Blend in and survive!</p>
      <p style="color:var(--gold);font-size:0.82rem;margin-top:8px">Hint: ${(data.cat||'').toUpperCase()}</p>
    </div>`;
  } else {
    box.innerHTML=`<div>
      <p style="color:var(--muted);font-size:0.85rem">Your secret person:</p>
      <h2 style="color:var(--blue);font-size:1.8rem;margin-top:8px">${data.secret}</h2>
      <p style="color:var(--muted);font-size:0.8rem;margin-top:8px">Give clues without saying this name!</p>
    </div>`;
  }
  go('screen-role');
}

function hideMyRole(){
  beep('tap');
  if(G.isHost){
    // host starts discussion for everyone
    const names=G.players.map(p=>p.name);
    broadcast({type:'discussion', players:names, timer:G.timer});
    startDiscussionClient(names, G.timer);
  } else {
    document.getElementById('my-role-box').innerHTML='<p>Role hidden. Waiting for host to start discussion...</p>';
  }
}

/* ============ DISCUSSION ============ */
function startDiscussionClient(names, timer){
  G.playerNames=names;
  const c=document.getElementById('disc-players');
  c.innerHTML=names.map((n,i)=>{
    let cls='ptag'; if(i===G.myIndex)cls+=' me';
    return `<span class="${cls}">${n}${i===G.myIndex?' (You)':''}</span>`;
  }).join('');

  document.getElementById('btn-govote').style.display=G.isHost?'block':'none';
  document.getElementById('disc-wait').style.display=G.isHost?'none':'block';
  go('screen-discussion');

  let t=timer;
  const el=document.getElementById('timer-display');
  el.textContent=t; el.style.color='var(--orange)';
  clearInterval(G.timerRef);
  G.timerRef=setInterval(()=>{
    t--; el.textContent=t;
    if(t<=10) el.style.color='var(--red)';
    if(t<=0) clearInterval(G.timerRef);
  },1000);
}

/* ============ VOTING ============ */
function hostStartVote(){
  clearInterval(G.timerRef);
  G.votes={}; G.voteCount=0;
  const names=G.players.map(p=>p.name);
  broadcast({type:'voteStart', players:names});
  showVoteScreen(names);
  beep('lose');
}

function showVoteScreen(names){
  G.playerNames=names;
  G.hasVoted=false;
  const grid=document.getElementById('vote-grid');
  grid.innerHTML='';

  names.forEach((n,i)=>{
    if(i===G.myIndex) return; // can't vote yourself
    const b=document.createElement('button');
    b.className='vbtn';
    b.textContent=n;
    b.style.animation=`bounceIn 0.3s ease ${i*0.05}s both`;
    b.onclick=()=>{
      if(G.hasVoted) return;
      document.querySelectorAll('.vbtn').forEach(v=>v.classList.remove('picked'));
      b.classList.add('picked');
      G.hasVoted=true;
      document.querySelectorAll('.vbtn').forEach(v=>v.disabled=true);
      beep('tap');
      if(G.isHost){
        G.votes[0]=i; G.voteCount++;
        updateVoteProgress();
        if(G.voteCount>=G.players.length) tallyVotes();
      } else {
        hostConn.send({type:'vote', target:i});
        document.getElementById('vote-progress').textContent='Vote sent! Waiting for others...';
      }
    };
    grid.appendChild(b);
  });

  document.getElementById('vote-progress').textContent=G.isHost?'Waiting for votes...':'';
  go('screen-vote');
}

function updateVoteProgress(){
  document.getElementById('vote-progress').textContent=`Votes in: ${G.voteCount}/${G.players.length}`;
}

/* ============ TALLY (HOST) ============ */
function tallyVotes(){
  clearInterval(G.timerRef);
  const counts={};
  Object.values(G.votes).forEach(v=>{ counts[v]=(counts[v]||0)+1; });

  let max=0, tied=[];
  for(const[idx,c]of Object.entries(counts)){
    if(c>max){max=c;tied=[parseInt(idx)];}
    else if(c===max)tied.push(parseInt(idx));
  }

  const suspected=tied[Math.floor(Math.random()*tied.length)];
  const isImp=G.imposters.includes(suspected);
  G.caughtIndex=suspected;

  saveStat('total');

  const result={
    type:'result',
    suspectedName:G.players[suspected].name,
    suspectedIndex:suspected,
    isImposter:isImp,
    imposterNames:G.imposters.map(i=>G.players[i].name),
    secret:G.secret,
    tied:tied.length>1
  };
  broadcast(result);
  showResult(result);
}

function showResult(data){
  const title=document.getElementById('res-title');
  const body=document.getElementById('res-body');
  const guessBox=document.getElementById('guess-box');
  const actions=document.getElementById('res-actions');
  const rematchBtn=document.getElementById('btn-rematch');
  const waitMsg=document.getElementById('res-wait');

  const tieNote=data.tied?'<p style="color:var(--muted);font-size:0.85rem">(Vote was tied — random pick among tied players)</p>':'';

  if(data.isImposter){
    beep('win');
    title.textContent='🎉 IMPOSTER CAUGHT!';
    title.style.color='var(--green)';
    body.innerHTML=`<p>You voted out <b>${data.suspectedName}</b> — an Imposter!</p>${tieNote}
      <p>The Imposter gets ONE chance to guess and steal victory.</p>`;

    if(G.myIndex===data.suspectedIndex){
      guessBox.style.display='';
      document.getElementById('guess-input').value='';
    } else {
      guessBox.style.display='none';
      body.innerHTML+='<p style="color:var(--muted)">Waiting for imposter\'s final guess...</p>';
    }
    actions.style.display='none';
  } else {
    beep('lose');
    title.textContent='👽 IMPOSTER ESCAPED!';
    title.style.color='var(--red)';
    body.innerHTML=`<p>You voted out <b>${data.suspectedName}</b> — innocent!</p>${tieNote}
      <p>Real Imposter(s): <b>${data.imposterNames.join(', ')}</b></p>
      <p style="margin-top:12px">Secret: <b>${data.secret}</b></p>`;
    guessBox.style.display='none';
    actions.style.display='flex';
    rematchBtn.style.display=G.isHost?'block':'none';
    waitMsg.style.display=G.isHost?'none':'block';
    saveStat('imp');
    confetti();
  }
  go('screen-result');
}

/* ============ FINAL GUESS ============ */
function submitGuess(){
  const guess=document.getElementById('guess-input').value.trim();
  if(!guess) return;
  beep('tap');
  if(G.isHost) checkFinalGuess(guess);
  else hostConn.send({type:'finalGuess', guess});
}

function checkFinalGuess(guess){
  const g=guess.trim().toLowerCase();
  const real=G.secret.toLowerCase();
  const match=g&&(g===real||real.includes(g)||g.includes(real.split(' ')[0].toLowerCase()));

  const result={
    type:'finalResult',
    imposterWon:match,
    secret:G.secret,
    guesserName:G.players[G.caughtIndex].name
  };
  broadcast(result);
  showFinalResult(result);
}

function showFinalResult(data){
  const title=document.getElementById('res-title');
  const body=document.getElementById('res-body');
  const guessBox=document.getElementById('guess-box');
  const actions=document.getElementById('res-actions');
  const rematchBtn=document.getElementById('btn-rematch');
  const waitMsg=document.getElementById('res-wait');

  guessBox.style.display='none';
  actions.style.display='flex';
  rematchBtn.style.display=G.isHost?'block':'none';
  waitMsg.style.display=G.isHost?'none':'block';

  if(data.imposterWon){
    beep('win');
    title.textContent='🏆 IMPOSTER STEALS VICTORY!';
    title.style.color='var(--gold)';
    body.innerHTML=`<p><b>${data.guesserName}</b> guessed it: <b>${data.secret}</b></p><p>Imposter wins!</p>`;
    saveStat('imp');
  } else {
    beep('win');
    title.textContent='🛡️ CREW WINS!';
    title.style.color='var(--blue)';
    body.innerHTML=`<p>The guess was wrong!</p><p>Secret: <b>${data.secret}</b></p><p>Crew defended the arena!</p>`;
    saveStat('crew');
  }
  confetti();
}

/* ============ REMATCH / LEAVE ============ */
function hostRematch(){
  beep('tap');
  G.votes={}; G.voteCount=0;
  startMatch();
}

function leaveGame(){
  beep('tap');
  clearInterval(G.timerRef);
  if(peer){ peer.destroy(); peer=null; }
  hostConn=null; conns=[];
  G.players=[]; G.myIndex=-1; G.isHost=false;
  loadStats();
  go('screen-home');
}

/* ============ STATS ============ */
function saveStat(k){
  const key='ia_'+k;
  localStorage.setItem(key,(parseInt(localStorage.getItem(key)||'0')+1).toString());
  loadStats();
}
function loadStats(){
  document.getElementById('s-total').textContent=localStorage.getItem('ia_total')||'0';
  document.getElementById('s-crew').textContent=localStorage.getItem('ia_crew')||'0';
  document.getElementById('s-imp').textContent=localStorage.getItem('ia_imp')||'0';
}
function resetAll(){
  if(confirm('Reset all scores?')){
    ['ia_total','ia_crew','ia_imp'].forEach(k=>localStorage.removeItem(k));
    loadStats(); beep('tap');
  }
}

/* ============ HELP ============ */
function showHelp(){document.getElementById('modal-help').style.display='flex';beep('tap');}
function closeHelp(){document.getElementById('modal-help').style.display='none';beep('tap');}

/* ============ CONFETTI ============ */
function confetti(){
  const cv=document.getElementById('confetti-canvas');
  const ctx=cv.getContext('2d');
  cv.width=window.innerWidth; cv.height=window.innerHeight;
  const pieces=Array.from({length:150},()=>({
    x:Math.random()*cv.width, y:Math.random()*-cv.height,
    r:Math.random()*5+3, dx:(Math.random()-0.5)*4, dy:Math.random()*3+2,
    color:`hsl(${Math.random()*360},90%,55%)`
  }));
  let f=0;
  function draw(){
    ctx.clearRect(0,0,cv.width,cv.height);
    pieces.forEach(p=>{
      p.x+=p.dx; p.y+=p.dy; p.dy+=0.04;
      ctx.fillStyle=p.color;
      ctx.fillRect(p.x,p.y,p.r,p.r*1.5);
    });
    f++;
    if(f<200) requestAnimationFrame(draw);
    else ctx.clearRect(0,0,cv.width,cv.height);
  }
  draw();
}

/* ============ INIT ============ */
loadStats();
