import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Play, Users, Trophy, Volume2, VolumeX, Eye, EyeOff, Timer, Shuffle, Search,
  Crown, Shield, Skull, Sparkles, RotateCcw, Home, History, HelpCircle, X,
  Plus, Trash2, Dices, Flame, Clapperboard, Target, Zap, AlertTriangle,
  Swords, Star, Medal, Clock, Lock, ChevronRight, RefreshCw,
} from 'lucide-react';
import { CATEGORY_META, DATABASE, DIFFICULTY_META, getPool, getExpertPool, pickRandom, shuffle, countNames, type CategoryId, type Difficulty } from './data/database';
import { loadSave, persist, ensurePlayer, type SaveData } from './lib/storage';
import { sfx, setMuted } from './lib/sound';
import Confetti from './components/Confetti';

type Screen = 'home' | 'setup' | 'reveal' | 'clue' | 'vote' | 'guess' | 'result' | 'leaderboard' | 'history';
type ModeId = 'classic' | 'double' | 'triple' | 'random' | 'naruto-only' | 'cricket-only' | 'tollywood-only' | 'expert' | 'custom' | 'reverse';

interface ModeDef { id: ModeId; name: string; desc: string; imposters: number; category: CategoryId | 'random' | 'any'; difficulty: Difficulty | 'any'; }

const MODES: ModeDef[] = [
  { id: 'classic', name: 'Classic Mode', desc: 'One imposter. Pure deduction.', imposters: 1, category: 'any', difficulty: 'any' },
  { id: 'double', name: 'Double Imposter', desc: 'Two imposters team up.', imposters: 2, category: 'any', difficulty: 'any' },
  { id: 'triple', name: 'Triple Imposter', desc: 'Three imposters. Chaos mode.', imposters: 3, category: 'any', difficulty: 'any' },
  { id: 'random', name: 'Random Category', desc: 'Surprise category every round.', imposters: 1, category: 'random', difficulty: 'any' },
  { id: 'naruto-only', name: 'Naruto Only', desc: 'Ninja world only.', imposters: 1, category: 'naruto', difficulty: 'any' },
  { id: 'cricket-only', name: 'Cricket Only', desc: 'Stadium legends only.', imposters: 1, category: 'cricket', difficulty: 'any' },
  { id: 'tollywood-only', name: 'Tollywood Only', desc: 'Cinema royalty only.', imposters: 1, category: 'tollywood', difficulty: 'any' },
  { id: 'expert', name: 'Expert Mode', desc: 'Obscure names + 2 imposters.', imposters: 2, category: 'any', difficulty: 'expert' },
  { id: 'custom', name: 'Custom Mode', desc: 'You control everything.', imposters: 1, category: 'any', difficulty: 'any' },
  { id: 'reverse', name: 'Reverse Imposter', desc: 'Imposters know the secret!', imposters: 1, category: 'any', difficulty: 'any' },
];

const CATS: CategoryId[] = ['naruto', 'cricket', 'tollywood'];
const DIFFS: Difficulty[] = ['easy', 'medium', 'hard', 'expert'];
const TIMERS = [60, 90, 120, 180];

function fmt(s: number) {
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${r.toString().padStart(2, '0')}`;
}

function catIcon(c: CategoryId) {
  if (c === 'naruto') return <Flame className="h-7 w-7" />;
  if (c === 'cricket') return <Trophy className="h-7 w-7" />;
  return <Clapperboard className="h-7 w-7" />;
}

export default function App() {
  const [save, setSave] = useState<SaveData>(() => loadSave());
  const [screen, setScreen] = useState<Screen>('home');
  const [showHow, setShowHow] = useState(false);
  const [confettiKey, setConfettiKey] = useState(0);
  const [splash, setSplash] = useState(true);
  useEffect(() => { const t = setTimeout(() => setSplash(false), 1400); return () => clearTimeout(t); }, []);

  // Setup state
  const [players, setPlayers] = useState<string[]>(['Player 1', 'Player 2', 'Player 3', 'Player 4', 'Player 5']);
  const [newName, setNewName] = useState('');
  const [category, setCategory] = useState<CategoryId | 'random'>('naruto');
  const [mode, setMode] = useState<ModeId>('classic');
  const [difficulty, setDifficulty] = useState<Difficulty>('easy');
  const [imposterCount, setImposterCount] = useState(1);
  const [timerSec, setTimerSec] = useState(90);
  const [randomize, setRandomize] = useState(true);
  const [setupError, setSetupError] = useState('');

  // Game state
  const [actualCategory, setActualCategory] = useState<CategoryId>('naruto');
  const [secret, setSecret] = useState('');
  const [assignments, setAssignments] = useState<{ player: string; isImposter: boolean }[]>([]);
  const [revealIdx, setRevealIdx] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [clueOrder, setClueOrder] = useState<string[]>([]);
  const [clueIdx, setClueIdx] = useState(0);
  const [timerLeft, setTimerLeft] = useState(90);
  const [timerRunning, setTimerRunning] = useState(false);
  const [spinName, setSpinName] = useState('');
  const [spinning, setSpinning] = useState(false);
  const [votes, setVotes] = useState<Record<string, string>>({});
  const [voteIdx, setVoteIdx] = useState(0);
  const [voteRevealed, setVoteRevealed] = useState(false);
  const [revote, setRevote] = useState(false);
  const [tied, setTied] = useState<string[]>([]);
  const [revoteVotes, setRevoteVotes] = useState<Record<string, string>>({});
  const [accused, setAccused] = useState('');
  const [tieNote, setTieNote] = useState('');
  const [guess, setGuess] = useState('');
  const [guessQuery, setGuessQuery] = useState('');
  const [guessCorrect, setGuessCorrect] = useState<boolean | null>(null);
  const [winner, setWinner] = useState<'normal' | 'imposter' | null>(null);
  const [deltas, setDeltas] = useState<Record<string, number>>({});
  const [voteTimer, setVoteTimer] = useState(60);
  const [voteTimerOn, setVoteTimerOn] = useState(false);
  const spinRef = useRef<number | null>(null);

  useEffect(() => { setMuted(!save.soundOn); }, [save.soundOn]);
  useEffect(() => { persist(save); }, [save]);

  // Clue timer
  useEffect(() => {
    if (!timerRunning) return;
    const id = setInterval(() => {
      setTimerLeft((t) => {
        if (t <= 1) { setTimerRunning(false); sfx.tick(); return 0; }
        if (t <= 5) sfx.tick();
        return t - 1;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [timerRunning]);

  // Vote timer
  useEffect(() => {
    if (!voteTimerOn) return;
    const id = setInterval(() => {
      setVoteTimer((t) => {
        if (t <= 1) { setVoteTimerOn(false); return 0; }
        return t - 1;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [voteTimerOn]);

  const leaderboard = useMemo(() => Object.values(save.stats).sort((a, b) => b.points - a.points), [save.stats]);
  const best = leaderboard[0];
  const totalNames = useMemo(() => countNames(), []);
  const isReverse = mode === 'reverse';
  const isExpert = mode === 'expert';

  function toggleSound() {
    setSave((s) => ({ ...s, soundOn: !s.soundOn }));
    sfx.click();
  }

  function applyMode(m: ModeId) {
    setMode(m);
    sfx.click();
    const def = MODES.find((x) => x.id === m)!;
    if (def.category !== 'any') setCategory(def.category);
    if (def.difficulty !== 'any') setDifficulty(def.difficulty);
    setImposterCount(def.imposters);
  }

  function addPlayer() {
    const n = newName.trim();
    if (!n) return;
    if (players.length >= 15) { setSetupError('Maximum 15 players.'); sfx.error(); return; }
    if (players.some((p) => p.toLowerCase() === n.toLowerCase())) { setSetupError('Duplicate name — each player must be unique.'); sfx.error(); return; }
    setPlayers([...players, n]);
    setNewName('');
    setSetupError('');
    sfx.click();
  }

  function removePlayer(i: number) {
    setPlayers(players.filter((_, idx) => idx !== i));
    sfx.click();
  }

  function startGame(rematch = false) {
    setSetupError('');
    const clean = players.map((p) => p.trim()).filter(Boolean);
    if (clean.length < 3) { setSetupError('Minimum 3 players required.'); sfx.error(); return; }
    if (clean.length > 15) { setSetupError('Maximum 15 players.'); sfx.error(); return; }
    if (new Set(clean.map((p) => p.toLowerCase())).size !== clean.length) { setSetupError('Duplicate player names found.'); sfx.error(); return; }
    if (imposterCount < 1 || imposterCount >= clean.length) { setSetupError('Imposter count must be at least 1 and less than player count.'); sfx.error(); return; }
    if (imposterCount > 3 && mode !== 'custom') { setSetupError('Too many imposters for this mode.'); sfx.error(); return; }

    // Resolve category
    let cat: CategoryId;
    if (mode === 'random' || category === 'random') cat = pickRandom(CATS);
    else if (mode === 'naruto-only') cat = 'naruto';
    else if (mode === 'cricket-only') cat = 'cricket';
    else if (mode === 'tollywood-only') cat = 'tollywood';
    else cat = category as CategoryId;

    const diff: Difficulty = isExpert ? 'expert' : difficulty;
    const pool = isExpert ? getExpertPool(cat) : getPool(cat, diff);
    const sec = pickRandom(pool);

    const order = randomize || rematch ? shuffle(clean) : [...clean];
    const imposterIdx = new Set<number>();
    while (imposterIdx.size < imposterCount) imposterIdx.add(Math.floor(Math.random() * order.length));
    const assign = order.map((player, i) => ({ player, isImposter: imposterIdx.has(i) }));

    setActualCategory(cat);
    setSecret(sec);
    setAssignments(assign);
    setRevealIdx(0);
    setRevealed(false);
    setClueOrder(shuffle(order));
    setClueIdx(0);
    setTimerLeft(timerSec);
    setTimerRunning(false);
    setVotes({});
    setVoteIdx(0);
    setVoteRevealed(false);
    setRevote(false);
    setTied([]);
    setRevoteVotes({});
    setAccused('');
    setTieNote('');
    setGuess('');
    setGuessQuery('');
    setGuessCorrect(null);
    setWinner(null);
    setDeltas({});
    setVoteTimer(60);
    setVoteTimerOn(false);
    setSpinName('');
    sfx.shuffle();
    setScreen('reveal');
    if (!rematch) setPlayers(clean);
  }

  function nextReveal() {
    if (revealIdx + 1 >= assignments.length) {
      setScreen('clue');
      setTimerLeft(timerSec);
      sfx.reveal();
    } else {
      setRevealIdx(revealIdx + 1);
      setRevealed(false);
      sfx.click();
    }
  }

  function spinRandom() {
    if (spinning) return;
    setSpinning(true);
    sfx.shuffle();
    let n = 0;
    const names = assignments.map((a) => a.player);
    spinRef.current = window.setInterval(() => {
      setSpinName(pickRandom(names));
      n++;
      if (n > 18) {
        if (spinRef.current) clearInterval(spinRef.current);
        setSpinName(pickRandom(names));
        setSpinning(false);
        sfx.reveal();
      }
    }, 90);
  }

  function tally(v: Record<string, string>): { counts: Record<string, number>; max: number; leaders: string[] } {
    const counts: Record<string, number> = {};
    Object.values(v).forEach((t) => { counts[t] = (counts[t] ?? 0) + 1; });
    let max = 0;
    Object.values(counts).forEach((c) => { if (c > max) max = c; });
    const leaders = Object.entries(counts).filter(([, c]) => c === max).map(([k]) => k);
    return { counts, max, leaders };
  }

  function castVote(votedFor: string) {
    const voter = assignments[voteIdx].player;
    sfx.vote();
    if (!revote) {
      const nv = { ...votes, [voter]: votedFor };
      setVotes(nv);
      if (voteIdx + 1 >= assignments.length) {
        const { leaders } = tally(nv);
        if (leaders.length > 1) {
          setTied(leaders);
          setRevote(true);
          setRevoteVotes({});
          setVoteIdx(0);
          setVoteRevealed(false);
          setTieNote(`Tie between ${leaders.join(' & ')} — revote among tied suspects!`);
        } else {
          finishVote(leaders[0], nv, '');
        }
      } else {
        setVoteIdx(voteIdx + 1);
        setVoteRevealed(false);
      }
    } else {
      const nv = { ...revoteVotes, [voter]: votedFor };
      setRevoteVotes(nv);
      if (voteIdx + 1 >= assignments.length) {
        const { leaders } = tally(nv);
        if (leaders.length > 1) {
          const pick = pickRandom(leaders);
          finishVote(pick, votes, `Still tied — coin flip chose ${pick}.`);
        } else {
          finishVote(leaders[0], votes, 'Revote decided the suspect.');
        }
      } else {
        setVoteIdx(voteIdx + 1);
        setVoteRevealed(false);
      }
    }
  }

  function finishVote(acc: string, finalVotes: Record<string, string>, note: string) {
    setAccused(acc);
    setTieNote(note);
    const accusedIsImposter = assignments.find((a) => a.player === acc)?.isImposter ?? false;
    if (accusedIsImposter) {
      setScreen('guess');
      sfx.reveal();
    } else {
      resolveGame('imposter', acc, null, finalVotes);
    }
  }

  function submitGuess() {
    if (!guess) { sfx.error(); return; }
    const correct = guess === secret;
    setGuessCorrect(correct);
    sfx.click();
    if (correct) resolveGame('imposter', accused, true, votes);
    else resolveGame('normal', accused, false, votes);
  }

  function resolveGame(w: 'normal' | 'imposter', acc: string, guessOk: boolean | null, finalVotes: Record<string, string>) {
    setWinner(w);
    const imposterNames = assignments.filter((a) => a.isImposter).map((a) => a.player);
    const normalNames = assignments.filter((a) => !a.isImposter).map((a) => a.player);
    const d: Record<string, number> = {};
    assignments.forEach((a) => { d[a.player] = 0; });

    // Correct votes: voted for any imposter
    Object.entries(finalVotes).forEach(([voter, target]) => {
      if (imposterNames.includes(target)) d[voter] = (d[voter] ?? 0) + 100;
    });
    if (w === 'normal') {
      normalNames.forEach((n) => { d[n] = (d[n] ?? 0) + 50; });
    } else {
      // Imposter wins
      if (!imposterNames.includes(acc)) {
        // escaped detection
        imposterNames.forEach((n) => { d[n] = (d[n] ?? 0) + 150; });
      } else if (guessOk) {
        // caught but guessed correctly
        d[acc] = (d[acc] ?? 0) + 100;
        imposterNames.forEach((n) => { if (n !== acc) d[n] = (d[n] ?? 0) + 50; });
      }
    }

    setDeltas(d);
    setSave((s) => {
      const stats = { ...s.stats };
      assignments.forEach((a) => {
        const st = ensurePlayer(stats, a.player);
        st.points += d[a.player] ?? 0;
        st.games += 1;
        const isImp = a.isImposter;
        if (w === 'normal') {
          if (isImp) st.losses += 1; else { st.wins += 1; st.normalWins += 1; }
        } else {
          if (isImp) { st.wins += 1; st.imposterWins += 1; } else st.losses += 1;
        }
        if ((finalVotes[a.player] && imposterNames.includes(finalVotes[a.player]))) st.correctVotes += 1;
      });
      const rec = {
        id: `${Date.now()}`,
        date: new Date().toLocaleString(),
        category: CATEGORY_META[actualCategory].name,
        secret,
        imposters: imposterNames,
        winner: w,
        players: assignments.map((a) => a.player),
      };
      return { ...s, stats, history: [rec, ...s.history].slice(0, 40), totalGames: s.totalGames + 1 };
    });
    setScreen('result');
    if (w === 'normal') { sfx.win(); setConfettiKey((k) => k + 1); }
    else sfx.lose();
  }

  function resetScores() {
    if (!window.confirm('Reset ALL scores and history? This cannot be undone.')) return;
    setSave((s) => ({ ...s, stats: {}, history: [], totalGames: 0 }));
    sfx.click();
  }

  const guessPool = useMemo(() => {
    const all = Array.from(new Set([...DATABASE[actualCategory].easy, ...DATABASE[actualCategory].medium, ...DATABASE[actualCategory].hard, ...DATABASE[actualCategory].expert]));
    const q = guessQuery.trim().toLowerCase();
    const filtered = q ? all.filter((n) => n.toLowerCase().includes(q)) : all;
    return filtered.slice(0, 60);
  }, [actualCategory, guessQuery]);

  const currentAssign = assignments[revealIdx];
  const voteVoter = assignments[voteIdx];
  const voteOptions = revote ? tied : assignments.map((a) => a.player).filter((p) => p !== voteVoter?.player);

  return (
    <div className="relative min-h-screen bg-[#050308] text-zinc-100">
      {splash && (
        <div className="fixed inset-0 z-[90] flex flex-col items-center justify-center bg-[#050308]">
          <div className="animate-pop flex h-20 w-20 items-center justify-center rounded-3xl bg-gradient-to-br from-purple-600 via-blue-600 to-orange-500 shadow-2xl shadow-purple-600/50">
            <Swords className="h-10 w-10 text-white" />
          </div>
          <p className="font-display mt-5 text-2xl font-black tracking-widest">IMPOSTER ARENA</p>
          <p className="mt-1 text-xs font-bold tracking-[0.3em] text-purple-300">TRUST NOBODY. FIND THE IMPOSTER!</p>
          <div className="mt-6 h-1.5 w-48 overflow-hidden rounded-full bg-white/10">
            <div className="h-full w-1/2 animate-pulse rounded-full bg-gradient-to-r from-purple-500 to-orange-500" />
          </div>
        </div>
      )}
      <Confetti burstKey={confettiKey} />
      {/* Animated background */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,#2e1065_0%,#050308_55%)]" />
        <div className="bg-arena-grid absolute inset-0 opacity-40" />
        <div className="animate-floaty absolute -left-24 top-16 h-72 w-72 rounded-full bg-purple-600/25 blur-3xl" />
        <div className="animate-floaty absolute -right-24 top-40 h-80 w-80 rounded-full bg-blue-600/20 blur-3xl" style={{ animationDelay: '1.2s' }} />
        <div className="animate-floaty absolute bottom-0 left-1/3 h-72 w-72 rounded-full bg-orange-500/15 blur-3xl" style={{ animationDelay: '2s' }} />
      </div>

      {/* Header */}
      <header className="sticky top-0 z-40 border-b border-white/10 bg-black/50 backdrop-blur-xl">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3">
          <button onClick={() => { setScreen('home'); sfx.click(); }} className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-purple-600 via-blue-600 to-orange-500 shadow-lg shadow-purple-600/40">
              <Swords className="h-5 w-5 text-white" />
            </span>
            <span className="text-left leading-none">
              <span className="font-display block text-sm font-black tracking-widest">IMPOSTER ARENA</span>
              <span className="block text-[10px] font-semibold tracking-[0.2em] text-purple-300">TRUST NOBODY. FIND THE IMPOSTER!</span>
            </span>
          </button>
          <nav className="flex items-center gap-1.5 sm:gap-2">
            <button onClick={() => setShowHow(true)} className="flex items-center gap-1.5 rounded-full border border-white/15 px-3 py-1.5 text-xs font-bold hover:bg-white/10"><HelpCircle className="h-4 w-4" /> <span className="hidden sm:inline">How to Play</span></button>
            <button onClick={() => { setScreen('leaderboard'); sfx.click(); }} className="flex items-center gap-1.5 rounded-full border border-white/15 px-3 py-1.5 text-xs font-bold hover:bg-white/10"><Trophy className="h-4 w-4 text-amber-400" /> <span className="hidden sm:inline">Leaderboard</span></button>
            <button onClick={() => { setScreen('history'); sfx.click(); }} className="hidden items-center gap-1.5 rounded-full border border-white/15 px-3 py-1.5 text-xs font-bold hover:bg-white/10 md:flex"><History className="h-4 w-4" /> History</button>
            <button onClick={toggleSound} className="flex h-9 w-9 items-center justify-center rounded-full border border-white/15 hover:bg-white/10" aria-label="Toggle sound">
              {save.soundOn ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4 text-red-400" />}
            </button>
          </nav>
        </div>
      </header>

      <main className="relative z-10 mx-auto max-w-6xl px-4 pb-24">
        {screen === 'home' && (
          <HomeScreen
            onPlay={() => { setScreen('setup'); sfx.click(); }}
            onHow={() => setShowHow(true)}
            onCategory={(c) => { setCategory(c); setScreen('setup'); sfx.click(); }}
            onMode={(m) => { applyMode(m); setScreen('setup'); }}
            leaderboard={leaderboard}
            best={best}
            totalGames={save.totalGames}
            totalNames={totalNames}
            onLeaderboard={() => setScreen('leaderboard')}
            onHistory={() => setScreen('history')}
          />
        )}

        {screen === 'setup' && (
          <SetupScreen
            players={players} newName={newName} setNewName={setNewName} addPlayer={addPlayer} removePlayer={removePlayer}
            category={category} setCategory={(c) => { setCategory(c); sfx.click(); }}
            mode={mode} applyMode={applyMode}
            difficulty={difficulty} setDifficulty={setDifficulty}
            imposterCount={imposterCount} setImposterCount={setImposterCount}
            timerSec={timerSec} setTimerSec={setTimerSec}
            randomize={randomize} setRandomize={setRandomize}
            error={setupError}
            onStart={() => startGame(false)}
            onBack={() => setScreen('home')}
          />
        )}

        {screen === 'reveal' && currentAssign && (
          <RevealScreen
            assign={currentAssign} idx={revealIdx} total={assignments.length}
            revealed={revealed} setRevealed={setRevealed}
            secret={secret} category={actualCategory} reverse={isReverse}
            onNext={nextReveal}
          />
        )}

        {screen === 'clue' && (
          <ClueScreen
            clueOrder={clueOrder} clueIdx={clueIdx} setClueIdx={setClueIdx}
            timerLeft={timerLeft} setTimerLeft={setTimerLeft} timerRunning={timerRunning} setTimerRunning={setTimerRunning}
            timerSec={timerSec} spinName={spinName} spinning={spinning} onSpin={spinRandom}
            category={actualCategory} secret={secret} reverse={isReverse}
            onVote={() => { setScreen('vote'); setVoteTimer(60); setVoteTimerOn(true); sfx.click(); }}
          />
        )}

        {screen === 'vote' && voteVoter && (
          <VoteScreen
            voter={voteVoter.player} idx={voteIdx} total={assignments.length}
            options={voteOptions} revealed={voteRevealed} setRevealed={setRevealed}
            onVote={castVote} revote={revote} tieNote={tieNote} tied={tied}
            voteTimer={voteTimer} voteTimerOn={voteTimerOn} setVoteTimerOn={setVoteTimerOn}
          />
        )}

        {screen === 'guess' && (
          <GuessScreen
            accused={accused} pool={guessPool} guess={guess} setGuess={setGuess}
            query={guessQuery} setQuery={setGuessQuery} onSubmit={submitGuess}
          />
        )}

        {screen === 'result' && (
          <ResultScreen
            winner={winner!} secret={secret} category={actualCategory}
            assignments={assignments} accused={accused} guess={guess} guessCorrect={guessCorrect}
            deltas={deltas} tieNote={tieNote}
            onRematch={() => startGame(true)}
            onRestart={() => { setScreen('setup'); sfx.click(); }}
            onHome={() => setScreen('home')}
          />
        )}

        {screen === 'leaderboard' && (
          <LeaderboardScreen leaderboard={leaderboard} onBack={() => setScreen('home')} onReset={resetScores} />
        )}

        {screen === 'history' && (
          <HistoryScreen history={save.history} onBack={() => setScreen('home')} onReset={resetScores} />
        )}
      </main>

      {/* How to play modal */}
      {showHow && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-4 backdrop-blur-sm sm:items-center" onClick={() => setShowHow(false)}>
          <div className="glass animate-pop max-h-[85vh] w-full max-w-lg overflow-y-auto rounded-3xl p-6" onClick={(e) => e.stopPropagation()}>
            <div className="mb-4 flex items-center justify-between">
              <h3 className="font-display text-lg font-black tracking-widest">HOW TO PLAY</h3>
              <button onClick={() => setShowHow(false)} className="rounded-full border border-white/15 p-1.5 hover:bg-white/10"><X className="h-4 w-4" /></button>
            </div>
            <ol className="space-y-3 text-sm leading-relaxed text-zinc-300">
              {[
                'Add 3–15 players. Pick a category (Naruto / Cricket / Tollywood) and a mode.',
                'Roles are assigned secretly. Pass the phone — each player privately reveals their role.',
                'Normal players all see the SAME secret person. Imposters see only "IMPOSTER" + a category hint.',
                'Clue round: everyone gives a clue about the secret person WITHOUT saying the name. Watch for vague or wrong clues!',
                'Discussion: use the timer and random player selector. Question each other.',
                'Voting: each player privately votes for the suspected imposter. Ties trigger a revote.',
                'If an imposter is caught, they get ONE final chance to guess the secret person.',
                'Scoring: correct vote +100, team win +50, escape +150, correct final guess +100.',
                'Reverse Mode flips it: imposters KNOW the secret, normals only get a hint. Good luck!',
              ].map((t, i) => (
                <li key={i} className="flex gap-3"><span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-purple-600 to-blue-600 text-xs font-black">{i + 1}</span><span>{t}</span></li>
              ))}
            </ol>
            <button onClick={() => { setShowHow(false); setScreen('setup'); }} className="animate-pulse-glow mt-6 flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-purple-600 via-blue-600 to-orange-500 py-3 font-display text-sm font-black tracking-widest"><Play className="h-4 w-4" /> PLAY NOW</button>
          </div>
        </div>
      )}

      <footer className="relative z-10 border-t border-white/10 py-8 text-center text-xs text-zinc-500">
        <p className="font-display font-black tracking-widest text-zinc-300">IMPOSTER ARENA — TRUST NOBODY. FIND THE IMPOSTER!</p>
        <p className="mt-1">Free forever · No login · No registration · Works offline · GitHub Pages ready</p>
      </footer>
    </div>
  );
}

/* ---------------- HOME ---------------- */
function HomeScreen(props: {
  onPlay: () => void; onHow: () => void; onCategory: (c: CategoryId) => void; onMode: (m: ModeId) => void;
  leaderboard: { name: string; points: number; wins: number; games: number }[]; best?: { name: string; points: number };
  totalGames: number; totalNames: number; onLeaderboard: () => void; onHistory: () => void;
}) {
  return (
    <div className="animate-slide-up">
      {/* Hero */}
      <section className="relative overflow-hidden rounded-[2rem] border border-white/10 bg-gradient-to-b from-purple-950/60 via-[#0a0614] to-black px-6 py-12 text-center sm:px-10 sm:py-16">
        <div className="animate-spin-slow absolute -right-16 -top-16 h-56 w-56 rounded-full border-2 border-dashed border-purple-500/30" />
        <div className="animate-spin-slow absolute -left-16 -bottom-16 h-56 w-56 rounded-full border-2 border-dashed border-orange-500/25" style={{ animationDirection: 'reverse' }} />
        <div className="relative">
          <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-purple-400/40 bg-purple-500/10 px-4 py-1.5 text-[11px] font-black tracking-[0.25em] text-purple-200">
            <Sparkles className="h-3.5 w-3.5" /> FREE PARTY GAME · NO LOGIN
          </div>
          <h1 className="font-display text-4xl font-black leading-none tracking-tight sm:text-6xl lg:text-7xl">
            <span className="text-shimmer">IMPOSTER</span><br />
            <span className="bg-gradient-to-r from-orange-400 via-amber-300 to-yellow-200 bg-clip-text text-transparent">ARENA</span>
          </h1>
          <p className="font-display mt-3 text-sm font-bold tracking-[0.35em] text-zinc-300 sm:text-base">TRUST NOBODY. FIND THE IMPOSTER!</p>
          <p className="mx-auto mt-4 max-w-xl text-sm text-zinc-400 sm:text-base">
            One phone. 3–15 friends. One secret celebrity. Everyone knows the name — except the imposter.
            Give clues, bluff, vote, and survive the arena.
          </p>
          <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <button onClick={props.onPlay} className="animate-pulse-glow flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-purple-600 via-blue-600 to-orange-500 px-8 py-4 font-display text-base font-black tracking-widest transition hover:scale-[1.03] sm:w-auto">
              <Play className="h-5 w-5 fill-white" /> PLAY NOW
            </button>
            <button onClick={props.onHow} className="glass flex w-full items-center justify-center gap-2 rounded-2xl px-8 py-4 font-display text-sm font-black tracking-widest transition hover:bg-white/10 sm:w-auto">
              <HelpCircle className="h-5 w-5 text-purple-300" /> HOW TO PLAY
            </button>
          </div>
          {/* Stats */}
          <div className="mx-auto mt-10 grid max-w-2xl grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              { k: 'Names in DB', v: `${props.totalNames}+` },
              { k: 'Games Played', v: `${props.totalGames}` },
              { k: 'Players', v: '3–15' },
              { k: 'Best Player', v: props.best ? props.best.name : '—' },
            ].map((s) => (
              <div key={s.k} className="glass rounded-2xl px-3 py-3">
                <div className="font-display truncate text-lg font-black text-white">{s.v}</div>
                <div className="text-[10px] font-bold uppercase tracking-widest text-zinc-400">{s.k}</div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Categories */}
      <section className="mt-10">
        <h2 className="font-display mb-1 flex items-center gap-2 text-lg font-black tracking-widest"><Target className="h-5 w-5 text-purple-400" /> CHOOSE YOUR ARENA</h2>
        <p className="mb-5 text-sm text-zinc-400">Three worlds. One imposter hiding inside.</p>
        <div className="grid gap-4 md:grid-cols-3">
          {CATS.map((c) => {
            const m = CATEGORY_META[c];
            const count = new Set([...DATABASE[c].easy, ...DATABASE[c].medium, ...DATABASE[c].hard, ...DATABASE[c].expert]).size;
            return (
              <button key={c} onClick={() => props.onCategory(c)} className={`group relative overflow-hidden rounded-3xl border border-white/10 bg-gradient-to-b from-white/[0.07] to-transparent p-6 text-left transition hover:-translate-y-1 hover:border-white/25`}>
                <div className={`absolute -right-10 -top-10 h-32 w-32 rounded-full bg-gradient-to-br ${m.gradient} opacity-25 blur-2xl transition group-hover:opacity-45`} />
                <div className={`relative flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br ${m.gradient} text-white shadow-lg ${m.glow}`}>{catIcon(c)}</div>
                <h3 className="font-display relative mt-4 text-xl font-black tracking-wide">{m.name.toUpperCase()}</h3>
                <p className="relative text-xs font-bold uppercase tracking-widest" style={{ color: m.accent }}>{m.tagline}</p>
                <p className="relative mt-2 text-sm text-zinc-400">{m.description}</p>
                <div className="relative mt-4 flex items-center justify-between">
                  <span className="rounded-full border border-white/15 px-3 py-1 text-xs font-bold">{count} names</span>
                  <span className="flex items-center gap-1 text-xs font-black tracking-widest text-white">ENTER <ChevronRight className="h-4 w-4 transition group-hover:translate-x-1" /></span>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Modes */}
      <section className="mt-10">
        <h2 className="font-display mb-1 flex items-center gap-2 text-lg font-black tracking-widest"><Dices className="h-5 w-5 text-orange-400" /> GAME MODES</h2>
        <p className="mb-5 text-sm text-zinc-400">Tap any mode to jump straight into setup.</p>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {MODES.map((m) => (
            <button key={m.id} onClick={() => props.onMode(m.id)} className="glass group rounded-2xl p-4 text-left transition hover:-translate-y-0.5 hover:border-purple-400/50 hover:bg-purple-500/10">
              <div className="font-display text-[13px] font-black leading-tight">{m.name}</div>
              <div className="mt-1 text-xs leading-snug text-zinc-400">{m.desc}</div>
              <div className="mt-2 text-[10px] font-black uppercase tracking-widest text-purple-300">{m.imposters} imposter{m.imposters > 1 ? 's' : ''}</div>
            </button>
          ))}
        </div>
      </section>

      {/* Leaderboard preview + How it works */}
      <section className="mt-10 grid gap-4 lg:grid-cols-2">
        <div className="glass rounded-3xl p-6">
          <div className="mb-4 flex items-center justify-between">
            <h3 className="font-display flex items-center gap-2 text-sm font-black tracking-widest"><Trophy className="h-4 w-4 text-amber-400" /> LEADERBOARD</h3>
            <button onClick={props.onLeaderboard} className="text-xs font-bold text-purple-300 hover:underline">View all</button>
          </div>
          {props.leaderboard.length === 0 ? (
            <p className="text-sm text-zinc-400">No games yet. Play your first round and claim the crown.</p>
          ) : (
            <ol className="space-y-2">
              {props.leaderboard.slice(0, 5).map((p, i) => (
                <li key={p.name} className="flex items-center justify-between rounded-xl bg-white/5 px-3 py-2">
                  <span className="flex items-center gap-2 text-sm font-bold">
                    <span className={`flex h-6 w-6 items-center justify-center rounded-full text-xs font-black ${i === 0 ? 'bg-amber-400 text-black' : 'bg-white/10'}`}>{i + 1}</span>
                    {p.name}
                  </span>
                  <span className="text-sm font-black text-amber-300">{p.points} pts</span>
                </li>
              ))}
            </ol>
          )}
          <button onClick={props.onHistory} className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl border border-white/15 py-2.5 text-xs font-black tracking-widest hover:bg-white/10"><History className="h-4 w-4" /> GAME HISTORY</button>
        </div>
        <div className="glass rounded-3xl p-6">
          <h3 className="font-display mb-4 flex items-center gap-2 text-sm font-black tracking-widest"><Zap className="h-4 w-4 text-orange-400" /> HOW A ROUND FLOWS</h3>
          <ol className="space-y-2.5 text-sm text-zinc-300">
            {['Players enter names (3–15)', 'Roles dealt secretly — pass the phone', 'Clue round: hint without naming', 'Discussion + random selector', 'Private voting (ties → revote)', 'Caught imposter gets final guess', 'Winner crowned + points awarded'].map((t, i) => (
              <li key={i} className="flex items-center gap-3"><span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-purple-600 to-orange-500 text-xs font-black">{i + 1}</span>{t}</li>
            ))}
          </ol>
        </div>
      </section>
    </div>
  );
}

/* ---------------- SETUP ---------------- */
function SetupScreen(props: {
  players: string[]; newName: string; setNewName: (s: string) => void; addPlayer: () => void; removePlayer: (i: number) => void;
  category: CategoryId | 'random'; setCategory: (c: CategoryId | 'random') => void;
  mode: ModeId; applyMode: (m: ModeId) => void;
  difficulty: Difficulty; setDifficulty: (d: Difficulty) => void;
  imposterCount: number; setImposterCount: (n: number) => void;
  timerSec: number; setTimerSec: (n: number) => void;
  randomize: boolean; setRandomize: (b: boolean) => void;
  error: string; onStart: () => void; onBack: () => void;
}) {
  const fixedCat = props.mode === 'naruto-only' ? 'naruto' : props.mode === 'cricket-only' ? 'cricket' : props.mode === 'tollywood-only' ? 'tollywood' : null;
  const fixedDiff = props.mode === 'expert' ? 'expert' : null;
  const fixedImp = ['classic', 'double', 'triple', 'expert', 'reverse', 'naruto-only', 'cricket-only', 'tollywood-only'].includes(props.mode);
  return (
    <div className="animate-slide-up mx-auto max-w-3xl pt-6">
      <button onClick={props.onBack} className="mb-4 flex items-center gap-2 text-sm font-bold text-zinc-400 hover:text-white"><Home className="h-4 w-4" /> Back to Home</button>
      <h2 className="font-display text-2xl font-black tracking-widest sm:text-3xl">PLAYER SETUP</h2>
      <p className="mt-1 text-sm text-zinc-400">3–15 players · One shared phone · Roles stay private until voting.</p>

      {props.error && <div className="mt-4 flex items-center gap-2 rounded-2xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm font-bold text-red-300"><AlertTriangle className="h-4 w-4" /> {props.error}</div>}

      {/* Players */}
      <div className="glass mt-6 rounded-3xl p-5">
        <h3 className="font-display mb-3 flex items-center gap-2 text-sm font-black tracking-widest"><Users className="h-4 w-4 text-purple-300" /> PLAYERS ({props.players.length}/15)</h3>
        <div className="flex gap-2">
          <input value={props.newName} onChange={(e) => props.setNewName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && props.addPlayer()} placeholder="Add player name…" maxLength={20} className="min-w-0 flex-1 rounded-xl border border-white/15 bg-black/40 px-4 py-3 text-sm font-semibold placeholder:text-zinc-500 focus:border-purple-400" />
          <button onClick={props.addPlayer} className="flex items-center gap-1 rounded-xl bg-gradient-to-r from-purple-600 to-blue-600 px-4 py-3 text-sm font-black"><Plus className="h-4 w-4" /> ADD</button>
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          {props.players.map((p, i) => (
            <span key={i} className="flex items-center gap-2 rounded-full border border-white/15 bg-white/5 py-1.5 pl-3 pr-1.5 text-sm font-bold">
              {p}
              <button onClick={() => props.removePlayer(i)} className="rounded-full bg-white/10 p-1 hover:bg-red-500/30" aria-label={`Remove ${p}`}><X className="h-3 w-3" /></button>
            </span>
          ))}
        </div>
        <label className="mt-4 flex cursor-pointer items-center gap-2 text-sm font-bold text-zinc-300">
          <input type="checkbox" checked={props.randomize} onChange={(e) => props.setRandomize(e.target.checked)} className="h-4 w-4 accent-purple-500" />
          <Shuffle className="h-4 w-4 text-purple-300" /> Randomize player order (recommended)
        </label>
      </div>

      {/* Mode */}
      <div className="glass mt-4 rounded-3xl p-5">
        <h3 className="font-display mb-3 flex items-center gap-2 text-sm font-black tracking-widest"><Dices className="h-4 w-4 text-orange-400" /> GAME MODE</h3>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {MODES.map((m) => (
            <button key={m.id} onClick={() => props.applyMode(m.id)} className={`rounded-xl border px-3 py-2.5 text-left text-xs font-bold transition ${props.mode === m.id ? 'border-purple-400 bg-purple-500/20 text-white' : 'border-white/10 bg-white/5 text-zinc-400 hover:bg-white/10'}`}>
              {m.name}
            </button>
          ))}
        </div>
        <p className="mt-2 text-xs text-zinc-500">{MODES.find((m) => m.id === props.mode)?.desc}</p>
      </div>

      {/* Category */}
      <div className="glass mt-4 rounded-3xl p-5">
        <h3 className="font-display mb-3 flex items-center gap-2 text-sm font-black tracking-widest"><Target className="h-4 w-4 text-emerald-400" /> CATEGORY</h3>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {CATS.map((c) => (
            <button key={c} disabled={!!fixedCat} onClick={() => props.setCategory(c)} className={`rounded-xl border px-3 py-3 text-sm font-black transition disabled:opacity-40 ${props.category === c ? 'border-white bg-white text-black' : 'border-white/10 bg-white/5 text-zinc-300 hover:bg-white/10'}`}>{CATEGORY_META[c].name}</button>
          ))}
          <button disabled={!!fixedCat} onClick={() => props.setCategory('random')} className={`rounded-xl border px-3 py-3 text-sm font-black transition disabled:opacity-40 ${props.category === 'random' ? 'border-purple-400 bg-purple-500/25 text-white' : 'border-white/10 bg-white/5 text-zinc-300 hover:bg-white/10'}`}>Random</button>
        </div>
        {fixedCat && <p className="mt-2 text-xs text-zinc-500">Locked by mode: {CATEGORY_META[fixedCat].name} Only.</p>}
      </div>

      {/* Difficulty + imposters + timer */}
      <div className="glass mt-4 rounded-3xl p-5">
        <h3 className="font-display mb-3 flex items-center gap-2 text-sm font-black tracking-widest"><Star className="h-4 w-4 text-amber-400" /> DIFFICULTY</h3>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {DIFFS.map((d) => (
            <button key={d} disabled={!!fixedDiff} onClick={() => props.setDifficulty(d)} className={`rounded-xl border px-3 py-2.5 text-left transition disabled:opacity-40 ${props.difficulty === d ? 'border-amber-400 bg-amber-400/15 text-white' : 'border-white/10 bg-white/5 text-zinc-400 hover:bg-white/10'}`}>
              <div className="text-sm font-black">{DIFFICULTY_META[d].label}</div>
              <div className="text-[10px] text-zinc-500">{DIFFICULTY_META[d].hint}</div>
            </button>
          ))}
        </div>

        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <div>
            <h4 className="mb-2 flex items-center gap-2 text-xs font-black uppercase tracking-widest text-zinc-400"><Skull className="h-4 w-4 text-red-400" /> Imposters</h4>
            <div className="flex gap-2">
              {[1, 2, 3].map((n) => (
                <button key={n} disabled={fixedImp} onClick={() => props.setImposterCount(n)} className={`flex-1 rounded-xl border py-2.5 font-display text-sm font-black transition disabled:opacity-40 ${props.imposterCount === n ? 'border-red-400 bg-red-500/20 text-white' : 'border-white/10 bg-white/5 text-zinc-400 hover:bg-white/10'}`}>{n}</button>
              ))}
            </div>
            {fixedImp && <p className="mt-1 text-[11px] text-zinc-500">Set by mode.</p>}
          </div>
          <div>
            <h4 className="mb-2 flex items-center gap-2 text-xs font-black uppercase tracking-widest text-zinc-400"><Timer className="h-4 w-4 text-blue-400" /> Round Timer</h4>
            <div className="flex gap-2">
              {TIMERS.map((t) => (
                <button key={t} onClick={() => props.setTimerSec(t)} className={`flex-1 rounded-xl border py-2.5 text-sm font-black transition ${props.timerSec === t ? 'border-blue-400 bg-blue-500/20 text-white' : 'border-white/10 bg-white/5 text-zinc-400 hover:bg-white/10'}`}>{t}s</button>
              ))}
            </div>
          </div>
        </div>
      </div>

      <button onClick={props.onStart} className="animate-pulse-glow mt-6 flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-purple-600 via-blue-600 to-orange-500 py-4 font-display text-base font-black tracking-widest transition hover:scale-[1.01]">
        <Play className="h-5 w-5 fill-white" /> START GAME — DEAL ROLES
      </button>
      <p className="mt-3 text-center text-xs text-zinc-500">Roles are dealt randomly. Pass the phone to each player in turn.</p>
    </div>
  );
}

/* ---------------- REVEAL ---------------- */
function RevealScreen(props: {
  assign: { player: string; isImposter: boolean }; idx: number; total: number;
  revealed: boolean; setRevealed: (b: boolean) => void;
  secret: string; category: CategoryId; reverse: boolean; onNext: () => void;
}) {
  const meta = CATEGORY_META[props.category];
  const isImp = props.assign.isImposter;
  // Normal mode: normals see secret, imposters don't. Reverse: imposters see secret, normals get hint only.
  const seesSecret = props.reverse ? isImp : !isImp;
  return (
    <div className="animate-slide-up mx-auto max-w-md pt-8 text-center">
      <div className="mb-2 text-xs font-black uppercase tracking-[0.3em] text-zinc-400">Player {props.idx + 1} of {props.total}</div>
      <div className="mb-1 h-2 overflow-hidden rounded-full bg-white/10">
        <div className="h-full rounded-full bg-gradient-to-r from-purple-500 to-blue-500 transition-all" style={{ width: `${((props.idx + 1) / props.total) * 100}%` }} />
      </div>
      <div className="glass mt-6 rounded-[2rem] p-8">
        <Lock className="mx-auto h-8 w-8 text-purple-300" />
        <h2 className="font-display mt-3 text-xl font-black tracking-widest">PASS THE PHONE TO</h2>
        <p className="font-display mt-1 text-3xl font-black text-white">{props.assign.player}</p>
        <p className="mt-2 text-sm text-zinc-400">Only {props.assign.player} should look. Tap reveal when ready.</p>

        {!props.revealed ? (
          <button onClick={() => { props.setRevealed(true); props.assign.isImposter && !props.reverse ? sfx.imposter() : sfx.reveal(); }} className="animate-pulse-glow mt-6 flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-purple-600 to-blue-600 py-4 font-display text-sm font-black tracking-widest">
            <Eye className="h-5 w-5" /> TAP TO REVEAL YOUR ROLE
          </button>
        ) : (
          <div className="animate-pop mt-6">
            {!isImp && !props.reverse && seesSecret ? (
              <div className="rounded-3xl border-2 border-emerald-400/60 bg-gradient-to-b from-white/10 to-transparent p-6">
                <div className="flex items-center justify-center gap-2 text-xs font-black uppercase tracking-widest text-emerald-300"><Shield className="h-4 w-4" /> You are NORMAL</div>
                <p className="mt-3 text-xs uppercase tracking-widest text-zinc-400">Secret person</p>
                <p className="font-display mt-1 text-2xl font-black leading-tight text-white sm:text-3xl">{props.secret}</p>
                <p className="mt-2 text-xs text-zinc-400">Category: {meta.name} · Give clues without saying the name!</p>
              </div>
            ) : isImp && props.reverse && seesSecret ? (
              <div className="rounded-3xl border-2 border-red-400/60 bg-gradient-to-b from-red-500/15 to-transparent p-6">
                <div className="flex items-center justify-center gap-2 text-xs font-black uppercase tracking-widest text-red-300"><Skull className="h-5 w-5" /> You are the IMPOSTER (Reverse)</div>
                <p className="mt-3 text-xs uppercase tracking-widest text-zinc-400">You know the secret</p>
                <p className="font-display mt-1 text-2xl font-black leading-tight text-white sm:text-3xl">{props.secret}</p>
                <p className="mt-2 text-xs text-zinc-300">Act innocent — don't reveal you know!</p>
              </div>
            ) : !isImp && props.reverse ? (
              <div className="rounded-3xl border-2 border-emerald-400/60 bg-gradient-to-b from-white/10 to-transparent p-6">
                <div className="flex items-center justify-center gap-2 text-xs font-black uppercase tracking-widest text-emerald-300"><Shield className="h-4 w-4" /> You are NORMAL (Reverse)</div>
                <p className="font-display mt-3 text-2xl font-black tracking-widest text-white">NORMAL</p>
                <p className="mt-2 text-sm text-zinc-300">You don't know the secret in Reverse mode.<br />Hint: <span className="font-black text-white">{meta.name} — {meta.tagline}</span></p>
              </div>
            ) : (
              <div className="rounded-3xl border-2 border-red-500/60 bg-gradient-to-b from-red-500/15 to-transparent p-6">
                <div className="flex items-center justify-center gap-2 text-xs font-black uppercase tracking-widest text-red-300"><Skull className="h-5 w-5" /> You are the IMPOSTER</div>
                <p className="font-display mt-3 text-3xl font-black tracking-widest text-red-400">IMPOSTER</p>
                <p className="mt-2 text-sm text-zinc-300">You don't know the secret. Bluff with vague clues — no hints given.</p>
              </div>
            )}
            <button onClick={props.onNext} className="mt-5 flex w-full items-center justify-center gap-2 rounded-2xl bg-white py-3.5 font-display text-sm font-black tracking-widest text-black transition hover:bg-zinc-200">
              <EyeOff className="h-4 w-4" /> HIDE & {props.idx + 1 < props.total ? 'NEXT PLAYER' : 'START CLUES'}
            </button>
            <p className="mt-2 text-[11px] text-zinc-500">Memorize it, then hide before passing the phone.</p>
          </div>
        )}
      </div>
    </div>
  );
}

/* ---------------- CLUE ---------------- */
function ClueScreen(props: {
  clueOrder: string[]; clueIdx: number; setClueIdx: (n: number) => void;
  timerLeft: number; setTimerLeft: (n: number) => void; timerRunning: boolean; setTimerRunning: (b: boolean) => void;
  timerSec: number; spinName: string; spinning: boolean; onSpin: () => void;
  category: CategoryId; secret: string; reverse: boolean; onVote: () => void;
}) {
  const meta = CATEGORY_META[props.category];
  return (
    <div className="animate-slide-up mx-auto max-w-2xl pt-6">
      <h2 className="font-display text-center text-2xl font-black tracking-widest">CLUE ROUND</h2>
      <p className="mt-1 text-center text-sm text-zinc-400">Category: <span className="font-black text-white">{meta.name}</span> · Give a clue without saying the name. Imposters: bluff!</p>

      {/* Timer */}
      <div className="glass mt-6 rounded-3xl p-6 text-center">
        <div className="flex items-center justify-center gap-2 text-xs font-black uppercase tracking-widest text-zinc-400"><Clock className="h-4 w-4" /> Discussion Timer</div>
        <div className={`font-display mt-2 text-6xl font-black tabular-nums ${props.timerLeft <= 10 ? 'text-red-400' : 'text-white'}`}>{fmt(props.timerLeft)}</div>
        <div className="mt-4 flex justify-center gap-2">
          <button onClick={() => { props.setTimerRunning(!props.timerRunning); sfx.click(); }} className="rounded-xl bg-gradient-to-r from-purple-600 to-blue-600 px-5 py-2.5 text-sm font-black">{props.timerRunning ? 'PAUSE' : 'START'}</button>
          <button onClick={() => { props.setTimerLeft(props.timerSec); props.setTimerRunning(false); sfx.click(); }} className="rounded-xl border border-white/15 px-5 py-2.5 text-sm font-black hover:bg-white/10">RESET</button>
        </div>
      </div>

      {/* Random selector */}
      <div className="glass mt-4 rounded-3xl p-6 text-center">
        <h3 className="font-display flex items-center justify-center gap-2 text-sm font-black tracking-widest"><Dices className="h-4 w-4 text-orange-400" /> RANDOM PLAYER SELECTOR</h3>
        <div className="font-display mt-3 min-h-[2.5rem] text-2xl font-black text-amber-300">{props.spinning ? '…' : (props.spinName || 'Who goes next?')}</div>
        <button onClick={props.onSpin} disabled={props.spinning} className="mt-3 rounded-xl bg-gradient-to-r from-orange-500 to-amber-500 px-6 py-2.5 text-sm font-black text-black disabled:opacity-50">{props.spinning ? 'SPINNING…' : 'SPIN'}</button>
      </div>

      {/* Clue order */}
      <div className="glass mt-4 rounded-3xl p-5">
        <h3 className="font-display mb-3 text-sm font-black tracking-widest">CLUE ORDER</h3>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {props.clueOrder.map((p, i) => (
            <button key={p} onClick={() => { props.setClueIdx(i); sfx.click(); }} className={`rounded-xl border px-3 py-2.5 text-sm font-bold transition ${i === props.clueIdx ? 'border-purple-400 bg-purple-500/20 text-white' : i < props.clueIdx ? 'border-white/10 bg-white/5 text-zinc-500 line-through' : 'border-white/10 bg-white/5 text-zinc-300 hover:bg-white/10'}`}>
              <span className="mr-1 text-xs text-zinc-500">{i + 1}.</span> {p}
            </button>
          ))}
        </div>
        <p className="mt-3 text-center text-sm text-zinc-400">Now giving clue: <span className="font-black text-white">{props.clueOrder[props.clueIdx]}</span></p>
        <div className="mt-2 flex justify-center gap-2">
          <button onClick={() => props.setClueIdx(Math.max(0, props.clueIdx - 1))} className="rounded-lg border border-white/15 px-4 py-2 text-xs font-black hover:bg-white/10">PREV</button>
          <button onClick={() => props.setClueIdx(Math.min(props.clueOrder.length - 1, props.clueIdx + 1))} className="rounded-lg border border-white/15 px-4 py-2 text-xs font-black hover:bg-white/10">NEXT</button>
        </div>
      </div>

      <button onClick={props.onVote} className="animate-pulse-glow mt-6 flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-red-600 via-orange-500 to-amber-500 py-4 font-display text-base font-black tracking-widest transition hover:scale-[1.01]">
        <Swords className="h-5 w-5" /> START VOTING
      </button>
    </div>
  );
}

/* ---------------- VOTE ---------------- */
function VoteScreen(props: {
  voter: string; idx: number; total: number; options: string[];
  revealed: boolean; setRevealed: (b: boolean) => void; onVote: (v: string) => void;
  revote: boolean; tieNote: string; tied: string[];
  voteTimer: number; voteTimerOn: boolean; setVoteTimerOn: (b: boolean) => void;
}) {
  return (
    <div className="animate-slide-up mx-auto max-w-md pt-6 text-center">
      <h2 className="font-display text-2xl font-black tracking-widest">VOTING ROUND</h2>
      {props.revote && <div className="mt-3 rounded-2xl border border-amber-400/50 bg-amber-400/10 px-4 py-3 text-sm font-bold text-amber-200">REVOTE — tied suspects: {props.tied.join(', ')}</div>}
      {props.tieNote && !props.revote && <p className="mt-2 text-xs text-zinc-400">{props.tieNote}</p>}
      <div className="mt-3 flex items-center justify-center gap-3 text-sm font-bold text-zinc-300">
        <span className="flex items-center gap-1"><Timer className="h-4 w-4" /> {fmt(props.voteTimer)}</span>
        <button onClick={() => props.setVoteTimerOn(!props.voteTimerOn)} className="rounded-lg border border-white/15 px-3 py-1 text-xs font-black hover:bg-white/10">{props.voteTimerOn ? 'PAUSE' : 'START'}</button>
      </div>
      <div className="mb-2 mt-4 text-xs font-black uppercase tracking-[0.3em] text-zinc-400">Voter {props.idx + 1} of {props.total}</div>
      <div className="mb-1 h-2 overflow-hidden rounded-full bg-white/10"><div className="h-full rounded-full bg-gradient-to-r from-red-500 to-orange-500 transition-all" style={{ width: `${((props.idx + 1) / props.total) * 100}%` }} /></div>

      <div className="glass mt-4 rounded-[2rem] p-6">
        {!props.revealed ? (
          <>
            <Lock className="mx-auto h-8 w-8 text-purple-300" />
            <p className="font-display mt-3 text-xl font-black tracking-widest">PASS TO {props.voter.toUpperCase()}</p>
            <p className="mt-1 text-sm text-zinc-400">Vote privately. Who is the imposter?</p>
            <button onClick={() => { props.setRevealed(true); sfx.click(); }} className="animate-pulse-glow mt-5 flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-purple-600 to-blue-600 py-3.5 font-display text-sm font-black tracking-widest"><Eye className="h-5 w-5" /> I'M {props.voter.toUpperCase()} — VOTE</button>
          </>
        ) : (
          <div className="animate-pop">
            <p className="text-sm font-bold text-zinc-300">{props.voter}, who do you suspect?</p>
            <div className="mt-4 grid gap-2">
              {props.options.map((o) => (
                <button key={o} onClick={() => props.onVote(o)} className="rounded-xl border border-white/15 bg-white/5 px-4 py-3 text-sm font-black transition hover:border-red-400 hover:bg-red-500/15">{o}</button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

/* ---------------- GUESS ---------------- */
function GuessScreen(props: {
  accused: string; pool: string[]; guess: string; setGuess: (s: string) => void;
  query: string; setQuery: (s: string) => void; onSubmit: () => void;
}) {
  return (
    <div className="animate-slide-up mx-auto max-w-md pt-8 text-center">
      <div className="glass rounded-[2rem] p-8">
        <Skull className="mx-auto h-10 w-10 text-red-400" />
        <h2 className="font-display mt-3 text-xl font-black tracking-widest text-red-300">CAUGHT!</h2>
        <p className="mt-1 text-sm text-zinc-300"><span className="font-black text-white">{props.accused}</span> was voted the imposter.</p>
        <p className="mt-2 rounded-xl bg-red-500/10 px-4 py-3 text-sm font-bold text-red-200">Final chance: guess the secret person to steal the win!</p>
        <div className="relative mt-4">
          <Search className="absolute left-3 top-3.5 h-4 w-4 text-zinc-500" />
          <input value={props.query} onChange={(e) => props.setQuery(e.target.value)} placeholder="Search names…" className="w-full rounded-xl border border-white/15 bg-black/40 py-3 pl-10 pr-4 text-sm font-semibold focus:border-red-400" />
        </div>
        <div className="mt-3 grid max-h-56 gap-1.5 overflow-y-auto pr-1 text-left">
          {props.pool.map((n) => (
            <button key={n} onClick={() => props.setGuess(n)} className={`rounded-lg border px-3 py-2 text-sm font-bold transition ${props.guess === n ? 'border-red-400 bg-red-500/20 text-white' : 'border-white/10 bg-white/5 text-zinc-300 hover:bg-white/10'}`}>{n}</button>
          ))}
          {props.pool.length === 0 && <p className="py-4 text-center text-sm text-zinc-500">No matches.</p>}
        </div>
        {props.guess && <p className="mt-3 text-sm font-bold">Your guess: <span className="text-amber-300">{props.guess}</span></p>}
        <button onClick={props.onSubmit} disabled={!props.guess} className="mt-4 flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-red-600 to-orange-500 py-3.5 font-display text-sm font-black tracking-widest disabled:opacity-40">LOCK IN GUESS</button>
      </div>
    </div>
  );
}

/* ---------------- RESULT ---------------- */
function ResultScreen(props: {
  winner: 'normal' | 'imposter'; secret: string; category: CategoryId;
  assignments: { player: string; isImposter: boolean }[]; accused: string;
  guess: string; guessCorrect: boolean | null; deltas: Record<string, number>; tieNote: string;
  onRematch: () => void; onRestart: () => void; onHome: () => void;
}) {
  const meta = CATEGORY_META[props.category];
  const imposters = props.assignments.filter((a) => a.isImposter).map((a) => a.player);
  return (
    <div className="animate-slide-up mx-auto max-w-2xl pt-8 text-center">
      <div className={`rounded-[2rem] border-2 p-8 ${props.winner === 'normal' ? 'border-emerald-400/50 bg-emerald-500/10' : 'border-red-500/50 bg-red-500/10'}`}>
        {props.winner === 'normal' ? <Crown className="mx-auto h-12 w-12 text-amber-400" /> : <Skull className="mx-auto h-12 w-12 text-red-400" />}
        <h2 className="font-display mt-3 text-3xl font-black tracking-widest sm:text-4xl">{props.winner === 'normal' ? 'NORMALS WIN!' : 'IMPOSTERS WIN!'}</h2>
        <p className="mt-2 text-sm text-zinc-300">
          {props.winner === 'normal'
            ? `${props.accused} was the imposter and failed the final guess. The arena is safe… this time.`
            : imposters.includes(props.accused)
              ? `${props.accused} was caught but guessed the secret correctly and stole the win!`
              : `${props.accused} was innocent. The imposter escaped detection!`}
        </p>
        <div className="glass mt-5 rounded-2xl p-4">
          <p className="text-xs font-black uppercase tracking-widest text-zinc-400">Secret person was</p>
          <p className="font-display mt-1 text-2xl font-black text-white sm:text-3xl">{props.secret}</p>
          <p className="text-xs text-zinc-400">{meta.name} · Imposters: {imposters.join(', ')} · Accused: {props.accused}</p>
          {props.guess && <p className="mt-1 text-xs font-bold">Final guess: {props.guess} {props.guessCorrect ? '✓ Correct' : '✗ Wrong'}</p>}
          {props.tieNote && <p className="mt-1 text-xs text-amber-300">{props.tieNote}</p>}
        </div>
      </div>

      <div className="glass mt-4 rounded-3xl p-5 text-left">
        <h3 className="font-display mb-3 flex items-center gap-2 text-sm font-black tracking-widest"><Medal className="h-4 w-4 text-amber-400" /> SCOREBOARD</h3>
        <div className="space-y-2">
          {[...props.assignments].sort((a, b) => (props.deltas[b.player] ?? 0) - (props.deltas[a.player] ?? 0)).map((a) => (
            <div key={a.player} className="flex items-center justify-between rounded-xl bg-white/5 px-3 py-2.5">
              <span className="flex items-center gap-2 text-sm font-bold">
                {a.isImposter ? <Skull className="h-4 w-4 text-red-400" /> : <Shield className="h-4 w-4 text-emerald-400" />}
                {a.player}
                <span className={`rounded-full px-2 py-0.5 text-[10px] font-black ${a.isImposter ? 'bg-red-500/20 text-red-300' : 'bg-emerald-500/20 text-emerald-300'}`}>{a.isImposter ? 'IMPOSTER' : 'NORMAL'}</span>
              </span>
              <span className="font-display text-sm font-black text-amber-300">+{props.deltas[a.player] ?? 0}</span>
            </div>
          ))}
        </div>
      </div>

      <div className="mt-6 grid grid-cols-3 gap-2">
        <button onClick={props.onRematch} className="animate-pulse-glow flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-purple-600 to-blue-600 py-3.5 font-display text-xs font-black tracking-widest sm:text-sm"><RefreshCw className="h-4 w-4" /> REMATCH</button>
        <button onClick={props.onRestart} className="flex items-center justify-center gap-2 rounded-2xl border border-white/15 py-3.5 font-display text-xs font-black tracking-widest hover:bg-white/10 sm:text-sm"><RotateCcw className="h-4 w-4" /> NEW SETUP</button>
        <button onClick={props.onHome} className="flex items-center justify-center gap-2 rounded-2xl border border-white/15 py-3.5 font-display text-xs font-black tracking-widest hover:bg-white/10 sm:text-sm"><Home className="h-4 w-4" /> HOME</button>
      </div>
    </div>
  );
}

/* ---------------- LEADERBOARD ---------------- */
function LeaderboardScreen(props: { leaderboard: { name: string; points: number; wins: number; losses: number; imposterWins: number; normalWins: number; games: number; correctVotes: number }[]; onBack: () => void; onReset: () => void }) {
  return (
    <div className="animate-slide-up mx-auto max-w-2xl pt-6">
      <button onClick={props.onBack} className="mb-4 flex items-center gap-2 text-sm font-bold text-zinc-400 hover:text-white"><Home className="h-4 w-4" /> Back</button>
      <h2 className="font-display flex items-center gap-2 text-2xl font-black tracking-widest"><Trophy className="h-6 w-6 text-amber-400" /> LEADERBOARD</h2>
      {props.leaderboard.length === 0 ? (
        <div className="glass mt-6 rounded-3xl p-10 text-center text-zinc-400">No scores yet. Play a round to crown your first champion.</div>
      ) : (
        <div className="mt-6 space-y-2">
          {props.leaderboard.map((p, i) => (
            <div key={p.name} className={`glass flex items-center justify-between rounded-2xl p-4 ${i === 0 ? 'border-amber-400/50' : ''}`}>
              <div className="flex items-center gap-3">
                <span className={`flex h-9 w-9 items-center justify-center rounded-full font-display text-sm font-black ${i === 0 ? 'bg-amber-400 text-black' : i === 1 ? 'bg-zinc-300 text-black' : i === 2 ? 'bg-orange-400 text-black' : 'bg-white/10'}`}>{i + 1}</span>
                <div>
                  <div className="font-black">{p.name} {i === 0 && <Crown className="inline h-4 w-4 text-amber-400" />}</div>
                  <div className="text-xs text-zinc-400">{p.wins}W · {p.losses}L · {p.games} games · {p.correctVotes} correct votes</div>
                </div>
              </div>
              <div className="text-right">
                <div className="font-display text-lg font-black text-amber-300">{p.points}</div>
                <div className="text-[10px] uppercase tracking-widest text-zinc-500">points</div>
              </div>
            </div>
          ))}
        </div>
      )}
      <button onClick={props.onReset} className="mt-6 flex w-full items-center justify-center gap-2 rounded-2xl border border-red-500/40 py-3 text-sm font-black text-red-300 hover:bg-red-500/10"><Trash2 className="h-4 w-4" /> RESET ALL SCORES</button>
    </div>
  );
}

/* ---------------- HISTORY ---------------- */
function HistoryScreen(props: { history: { id: string; date: string; category: string; secret: string; imposters: string[]; winner: string; players: string[] }[]; onBack: () => void; onReset: () => void }) {
  return (
    <div className="animate-slide-up mx-auto max-w-2xl pt-6">
      <button onClick={props.onBack} className="mb-4 flex items-center gap-2 text-sm font-bold text-zinc-400 hover:text-white"><Home className="h-4 w-4" /> Back</button>
      <h2 className="font-display flex items-center gap-2 text-2xl font-black tracking-widest"><History className="h-6 w-6 text-purple-400" /> GAME HISTORY</h2>
      {props.history.length === 0 ? (
        <div className="glass mt-6 rounded-3xl p-10 text-center text-zinc-400">No games recorded yet.</div>
      ) : (
        <div className="mt-6 space-y-2">
          {props.history.map((h) => (
            <div key={h.id} className="glass rounded-2xl p-4">
              <div className="flex items-center justify-between">
                <span className="font-black">{h.secret}</span>
                <span className={`rounded-full px-2.5 py-1 text-[10px] font-black ${h.winner === 'normal' ? 'bg-emerald-500/20 text-emerald-300' : 'bg-red-500/20 text-red-300'}`}>{h.winner === 'normal' ? 'NORMALS WIN' : 'IMPOSTERS WIN'}</span>
              </div>
              <div className="mt-1 text-xs text-zinc-400">{h.category} · Imposters: {h.imposters.join(', ')} · {h.players.length} players · {h.date}</div>
            </div>
          ))}
        </div>
      )}
      <button onClick={props.onReset} className="mt-6 flex w-full items-center justify-center gap-2 rounded-2xl border border-red-500/40 py-3 text-sm font-black text-red-300 hover:bg-red-500/10"><Trash2 className="h-4 w-4" /> RESET ALL SCORES</button>
    </div>
  );
}
