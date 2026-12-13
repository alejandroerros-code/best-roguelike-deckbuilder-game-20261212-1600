'use strict';
/* Sporebound Court — an original roguelike deckbuilder.
   You are the Warden of a fungal court gone to rot. Climb nine floors of the
   Hollow Grove on a branching map, fight with a deck you build as you go,
   gather relics and potions, and dethrone the Pale Mycelium King.
   Mouse: click a card, then click a foe if it needs a target.
   Keys: 1-9 play/select a card, Space ends the turn, D shows the deck,
   M mutes, Esc cancels. Everything is drawn with CSS and unicode glyphs;
   every sound is synthesized with WebAudio. No network, no assets. */

// ---------- seeded random ----------
const params = new URLSearchParams(location.search);
let seedState = (parseInt(params.get('seed') || '0', 10) || (Date.now() % 2147483647)) >>> 0;
function rnd() { seedState ^= seedState << 13; seedState ^= seedState >>> 17; seedState ^= seedState << 5; seedState >>>= 0; return seedState / 4294967296; }
function ri(a, b) { return a + Math.floor(rnd() * (b - a + 1)); }
function pick(arr) { return arr[Math.floor(rnd() * arr.length)]; }
function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
const $ = (s, el) => (el || document).querySelector(s);
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// ---------- sound (WebAudio, synthesized) ----------
let audioCtx = null, muted = false;
function tone(freq, dur, type, vol, slide) {
  if (muted) return;
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    const t = audioCtx.currentTime, o = audioCtx.createOscillator(), g = audioCtx.createGain();
    o.type = type || 'sine'; o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t + dur);
    g.gain.setValueAtTime(vol || 0.12, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(audioCtx.destination); o.start(t); o.stop(t + dur);
  } catch (e) { /* audio is a garnish, never a gate */ }
}
const sfx = {
  card: () => tone(620, 0.09, 'triangle', 0.08, 240),
  hit: () => { tone(180, 0.16, 'sawtooth', 0.13, -110); tone(90, 0.2, 'square', 0.07, -40); },
  block: () => tone(340, 0.14, 'triangle', 0.11, -80),
  hurt: () => tone(140, 0.22, 'sawtooth', 0.12, -70),
  heal: () => { tone(523, 0.16, 'sine', 0.1); setTimeout(() => tone(784, 0.22, 'sine', 0.1), 90); },
  gold: () => { tone(988, 0.1, 'square', 0.06); setTimeout(() => tone(1319, 0.16, 'square', 0.06), 70); },
  win: () => [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => tone(f, 0.34, 'triangle', 0.12), i * 140)),
  lose: () => [392, 330, 262, 196].forEach((f, i) => setTimeout(() => tone(f, 0.4, 'triangle', 0.12), i * 180)),
  turn: () => tone(440, 0.1, 'triangle', 0.07, 120),
};

// ---------- drifting spore backdrop ----------
(function spores() {
  const cv = $('#bg'), ctx = cv.getContext('2d');
  const dots = Array.from({ length: 90 }, () => ({ x: Math.random() * 1280, y: Math.random() * 720, r: 1 + Math.random() * 2.6, s: 0.12 + Math.random() * 0.4, p: Math.random() * 6.28 }));
  (function frame(t) {
    ctx.clearRect(0, 0, 1280, 720);
    for (const d of dots) {
      d.y -= d.s; d.x += Math.sin(t / 1600 + d.p) * 0.25;
      if (d.y < -6) { d.y = 726; d.x = Math.random() * 1280; }
      ctx.beginPath(); ctx.arc(d.x, d.y, d.r, 0, 6.29);
      ctx.fillStyle = 'rgba(190,255,190,0.5)'; ctx.fill();
    }
    requestAnimationFrame(frame);
  })(0);
})();

// ---------- card catalogue ----------
let uidSeq = 1;
function inst(id, up) { return { id, up: !!up, uid: uidSeq++ }; }
const CARDS = {
  strike:    { name: 'Thorn Strike', cost: 1, type: 'attack', rarity: 'starter', icon: '🗡️', target: true,
               text: u => `Deal ${u ? 9 : 6} damage.`, play: (c, t, u) => hitFoe(t, u ? 9 : 6) },
  defend:    { name: 'Bark Guard', cost: 1, type: 'skill', rarity: 'starter', icon: '🛡️',
               text: u => `Gain ${u ? 9 : 6} Block.`, play: (c, t, u) => gainBlock(u ? 9 : 6) },
  bash:      { name: 'Root Slam', cost: 2, type: 'attack', rarity: 'starter', icon: '🌳', target: true,
               text: u => `Deal ${u ? 10 : 8} damage. Apply ${u ? 3 : 2} Vulnerable.`,
               play: (c, t, u) => { hitFoe(t, u ? 10 : 8); addStatus(t, 'vuln', u ? 3 : 2); } },
  dart:      { name: 'Spore Dart', cost: 1, type: 'attack', rarity: 'common', icon: '🍄', target: true,
               text: u => `Deal ${u ? 5 : 3} damage. Apply ${u ? 4 : 3} Poison.`,
               play: (c, t, u) => { hitFoe(t, u ? 5 : 3); addStatus(t, 'poison', u ? 4 : 3); } },
  cleave:    { name: 'Scythe Sweep', cost: 1, type: 'attack', rarity: 'common', icon: '🌙',
               text: u => `Deal ${u ? 6 : 4} damage to ALL foes.`, play: (c, t, u) => foesAlive().forEach(f => hitFoe(f, u ? 6 : 4)) },
  sapjab:    { name: 'Sap Jab', cost: 0, type: 'attack', rarity: 'common', icon: '💧', target: true,
               text: u => `Deal ${u ? 5 : 3} damage.`, play: (c, t, u) => hitFoe(t, u ? 5 : 3) },
  barkskin:  { name: 'Bark Skin', cost: 1, type: 'skill', rarity: 'common', icon: '🪵',
               text: u => `Gain ${u ? 7 : 4} Block. Draw 1 card.`, play: (c, t, u) => { gainBlock(u ? 7 : 4); drawCards(1); } },
  pollen:    { name: 'Withering Pollen', cost: 1, type: 'skill', rarity: 'common', icon: '🌼', target: true,
               text: u => `Apply ${u ? 3 : 2} Weak and 1 Vulnerable.`,
               play: (c, t, u) => { addStatus(t, 'weak', u ? 3 : 2); addStatus(t, 'vuln', 1); } },
  photo:     { name: 'Photosynthesis', cost: 1, type: 'skill', rarity: 'common', icon: '☀️',
               text: u => `Draw ${u ? 3 : 2} cards.`, play: (c, t, u) => drawCards(u ? 3 : 2) },
  volley:    { name: 'Thorn Volley', cost: 1, type: 'attack', rarity: 'common', icon: '🏹', target: true,
               text: u => `Deal ${u ? 3 : 2} damage 3 times.`, play: (c, t, u) => { for (let i = 0; i < 3; i++) hitFoe(t, u ? 3 : 2); } },
  compost:   { name: 'Compost', cost: 0, type: 'skill', rarity: 'common', icon: '🍂',
               text: u => `Draw ${u ? 3 : 2} cards. Discard 1 at random.`,
               play: (c, t, u) => { drawCards(u ? 3 : 2); if (C.hand.length) C.discard.push(C.hand.splice(Math.floor(rnd() * C.hand.length), 1)[0]); } },
  trunk:     { name: 'Falling Trunk', cost: 2, type: 'attack', rarity: 'uncommon', icon: '🪓', target: true,
               text: u => `Deal ${u ? 18 : 14} damage.`, play: (c, t, u) => hitFoe(t, u ? 18 : 14) },
  canopy:    { name: 'Canopy Wall', cost: 2, type: 'skill', rarity: 'uncommon', icon: '🌿',
               text: u => `Gain ${u ? 18 : 14} Block.`, play: (c, t, u) => gainBlock(u ? 18 : 14) },
  cloud:     { name: 'Spore Cloud', cost: 2, type: 'skill', rarity: 'uncommon', icon: '☁️',
               text: u => `Apply ${u ? 6 : 4} Poison to ALL foes.`, play: (c, t, u) => foesAlive().forEach(f => addStatus(f, 'poison', u ? 6 : 4)) },
  shieldslam:{ name: 'Shield Slam', cost: 1, type: 'attack', rarity: 'uncommon', icon: '🔨', target: true,
               text: u => `Deal damage equal to your Block${u ? ' + 4' : ''}.`, play: (c, t, u) => hitFoe(t, C.block + (u ? 4 : 0)) },
  sunspore:  { name: 'Sunspore', cost: 0, type: 'skill', rarity: 'uncommon', icon: '✨', exhaust: true,
               text: u => `Gain 1 Energy.${u ? ' Draw 1 card.' : ''} Exhaust.`,
               play: (c, t, u) => { C.energy += 1; if (u) drawCards(1); } },
  regrowth:  { name: 'Regrowth', cost: 1, type: 'skill', rarity: 'uncommon', icon: '💚', exhaust: true,
               text: u => `Heal ${u ? 7 : 4} HP. Exhaust.`, play: (c, t, u) => healHero(u ? 7 : 4) },
  cracked:   { name: 'Cracked Shell', cost: 0, type: 'skill', rarity: 'uncommon', icon: '🥚', target: true,
               text: u => `Apply ${u ? 3 : 2} Vulnerable.`, play: (c, t, u) => addStatus(t, 'vuln', u ? 3 : 2) },
  harvest:   { name: 'Harvest', cost: 2, type: 'attack', rarity: 'uncommon', icon: '🌾', target: true,
               text: u => `Deal ${u ? 13 : 10} damage. Double if the foe is Poisoned.`,
               play: (c, t, u) => hitFoe(t, (u ? 13 : 10) * (t.poison > 0 ? 2 : 1)) },
  might:     { name: 'Rooted Might', cost: 1, type: 'power', rarity: 'rare', icon: '💪',
               text: u => `Gain ${u ? 3 : 2} Strength for this fight.`, play: (c, t, u) => { C.strength += u ? 3 : 2; log('Your roots deepen: +' + (u ? 3 : 2) + ' Strength.'); } },
  thornmantle:{ name: 'Thorn Mantle', cost: 1, type: 'power', rarity: 'rare', icon: '🌵',
               text: u => `Gain ${u ? 5 : 3} Thorns for this fight.`, play: (c, t, u) => { C.thorns += u ? 5 : 3; log('Thorns sprout along your cloak.'); } },
  web:       { name: 'Mycelial Web', cost: 2, type: 'power', rarity: 'rare', icon: '🕸️',
               text: u => `Heal ${u ? 5 : 3} HP at the start of each turn.`, play: (c, t, u) => { C.regen += u ? 5 : 3; log('The web knits your wounds each dawn.'); } },
  bloom:     { name: 'Final Bloom', cost: 2, type: 'skill', rarity: 'rare', icon: '🌸', exhaust: true,
               text: u => `Draw ${u ? 4 : 3} cards. Gain 1 Energy. Exhaust.`,
               play: (c, t, u) => { drawCards(u ? 4 : 3); C.energy += 1; } },
  rot:       { name: 'Spore Rot', cost: 99, type: 'status', rarity: 'status', icon: '🦠',
               text: () => 'Unplayable. It clogs your hand until discarded.', play: () => {} },
};
const REWARD_POOL = Object.keys(CARDS).filter(id => ['common', 'uncommon', 'rare'].includes(CARDS[id].rarity));

// ---------- relics & potions ----------
const RELICS = {
  sporeheart: { name: 'Sporeheart', icon: '❤️', text: '+10 Max HP, heal 10 now.' },
  ironbark:   { name: 'Ironbark Charm', icon: '🪵', text: 'Start each fight with 6 Block.' },
  swiftcap:   { name: 'Swiftcap', icon: '🍄', text: 'Draw 1 extra card on turn 1.' },
  embercap:   { name: 'Embercap', icon: '🔥', text: 'All foes take 2 damage at the start of your turn.' },
  goldcap:    { name: 'Gilded Cap', icon: '🪙', text: 'Gain 25% more gold from fights.' },
  thorncap:   { name: 'Thorncap Brooch', icon: '🌹', text: 'Start each fight with 3 Thorns.' },
  suncap:     { name: 'Suncap Crown', icon: '👑', text: '+1 Energy every turn.' },
  healcap:    { name: 'Mending Cap', icon: '🩹', text: 'Heal 3 HP after each fight.' },
  mightcap:   { name: 'Ogre Cap', icon: '🍖', text: 'Start each fight with 1 Strength.' },
  shopcap:    { name: 'Merchant Cap', icon: '🎩', text: 'Shop prices are 20% lower.' },
};
const POTIONS = {
  heal:   { name: 'Dewdrop Draught', icon: '🧪', text: 'Heal 12 HP.', use: () => healHero(12) },
  energy: { name: 'Lightning Sap', icon: '⚡', text: 'Gain 2 Energy.', use: () => { C.energy += 2; } },
  bomb:   { name: 'Puffball Bomb', icon: '💥', text: 'Deal 12 damage to ALL foes.', use: () => foesAlive().forEach(f => rawDamage(f, 12)) },
  block:  { name: 'Stonebark Tonic', icon: '🪨', text: 'Gain 14 Block.', use: () => gainBlock(14) },
};

// ---------- foes ----------
const FOES = {
  imp:    { name: 'Bramble Imp', icon: '👺', hp: 24, moves: [
    { kind: 'atk', amt: 6 }, { kind: 'atk', amt: 4, hits: 2 }, { kind: 'debuff', weak: 1, label: 'Sap Hex' }] },
  toad:   { name: 'Mire Toad', icon: '🐸', hp: 34, moves: [
    { kind: 'atk', amt: 7 }, { kind: 'def', amt: 8, str: 1 }, { kind: 'poison', amt: 2 }] },
  moth:   { name: 'Glass Moth', icon: '🦋', hp: 22, moves: [
    { kind: 'atk', amt: 5, vuln: 1 }, { kind: 'atk', amt: 10 }, { kind: 'buff', str: 2, label: 'Moon Dust' }] },
  knight: { name: 'Hollow Knight', icon: '♞', hp: 44, moves: [
    { kind: 'atk', amt: 10 }, { kind: 'def', amt: 12 }, { kind: 'atk', amt: 7, hits: 2 }] },
  witch:  { name: 'Spore Witch', icon: '🧙', hp: 36, moves: [
    { kind: 'poison', amt: 3 }, { kind: 'atk', amt: 8 }, { kind: 'rot', amt: 6, label: 'Sow Rot' }] },
  bat:    { name: 'Cavern Bat', icon: '🦇', hp: 20, moves: [
    { kind: 'atk', amt: 4, hits: 2 }, { kind: 'atk', amt: 7 }, { kind: 'buff', str: 1, label: 'Shriek' }] },
  revenant:{ name: 'Antler Revenant', icon: '🦌', hp: 88, elite: true, moves: [
    { kind: 'atk', amt: 14 }, { kind: 'atk', amt: 6, hits: 3 }, { kind: 'def', amt: 10, str: 2 }, { kind: 'debuff', weak: 2, vuln: 1, label: 'Grave Chill' }] },
  golem:  { name: 'Mossback Golem', icon: '🗿', hp: 98, elite: true, moves: [
    { kind: 'atk', amt: 16 }, { kind: 'def', amt: 16 }, { kind: 'atk', amt: 10, weak: 1 }] },
  king:   { name: 'The Pale Mycelium King', icon: '👑', hp: 138, boss: true, moves: [
    { kind: 'atk', amt: 15 }, { kind: 'atk', amt: 8, hits: 2 }, { kind: 'poison', amt: 4, def: 12 },
    { kind: 'buff', str: 2, label: 'Royal Decree' }, { kind: 'debuff', weak: 1, vuln: 1, label: 'Wither' }] },
};
function intentText(f) {
  const m = f.intent; if (!m) return '';
  const atk = m.kind === 'atk' ? Math.floor((m.amt + f.strength) * (f.weak > 0 ? 0.75 : 1)) : 0;
  if (m.kind === 'atk') return `⚔ ${atk}${m.hits > 1 ? '×' + m.hits : ''}${m.vuln ? ' +Vuln' : ''}${m.weak ? ' +Weak' : ''}`;
  if (m.kind === 'def') return `🛡 ${m.amt}${m.str ? ' +Str' : ''}`;
  if (m.kind === 'buff') return `✦ ${m.label || 'Buff'} +${m.str} Str`;
  if (m.kind === 'debuff') return `☠ ${m.label || 'Hex'}`;
  if (m.kind === 'poison') return `🧪 Poison ${m.amt}`;
  if (m.kind === 'rot') return `🦠 ${m.label || 'Rot'} +🛡${m.amt}`;
  return '?';
}
function intentCalm(f) { return f.intent && f.intent.kind !== 'atk'; }

// ---------- run state ----------
let G = null;   // the run
let C = null;   // the current combat
let screen = 'title';
let ascension = 0;
let selected = null;      // hand index awaiting a target
let overlay = null;       // 'deck' | {pick:'upgrade'|'remove', then} | null
let logLine = '';
function log(s) { logLine = s; }
const hasRelic = id => G && G.relics.includes(id);

function newRun(asc) {
  const deck = [];
  for (let i = 0; i < 5; i++) deck.push(inst('strike'));
  for (let i = 0; i < 4; i++) deck.push(inst('defend'));
  deck.push(inst('bash')); deck.push(inst('dart'));
  G = {
    asc, hp: 80, maxhp: 80, gold: 60, deck, relics: [], potions: ['heal'],
    floor: -1, nodeId: null, map: genMap(), kills: 0, turns: 0, cardsPlayed: 0, started: Date.now(),
  };
  screen = 'map'; log('Choose your path through the Hollow Grove.');
  render();
}

// branching map: 9 floors, boss on top
function genMap() {
  const floors = [];
  for (let f = 0; f < 9; f++) {
    if (f === 8) { floors.push([{ id: '8-0', floor: 8, type: 'boss', x: 0.5, next: [] }]); continue; }
    const n = f === 0 ? 3 : ri(2, 4), row = [];
    for (let i = 0; i < n; i++) {
      let type = 'fight';
      const r = rnd();
      if (f === 7) type = i === 0 ? 'rest' : (r < 0.5 ? 'shop' : 'rest');
      else if (f >= 2 && r < 0.16) type = 'elite';
      else if (r < 0.30) type = 'event';
      else if (r < 0.42) type = 'rest';
      else if (r < 0.52) type = 'shop';
      row.push({ id: f + '-' + i, floor: f, type, x: n === 1 ? 0.5 : 0.16 + 0.68 * (i / (n - 1)) + (rnd() - 0.5) * 0.11, next: [] });
    }
    floors.push(row);
  }
  for (let f = 0; f < 8; f++) {
    for (const node of floors[f]) {
      const above = floors[f + 1];
      const sorted = [...above].sort((a, b) => Math.abs(a.x - node.x) - Math.abs(b.x - node.x));
      node.next.push(sorted[0].id);
      if (sorted[1] && rnd() < 0.55) node.next.push(sorted[1].id);
    }
    // guarantee every node above is reachable
    for (const up of floors[f + 1]) {
      if (!floors[f].some(n => n.next.includes(up.id))) {
        const near = [...floors[f]].sort((a, b) => Math.abs(a.x - up.x) - Math.abs(b.x - up.x))[0];
        near.next.push(up.id);
      }
    }
  }
  return floors;
}
function nodeById(id) { for (const row of G.map) for (const n of row) if (n.id === id) return n; return null; }
function availableNodes() {
  if (G.floor < 0) return G.map[0];
  const cur = nodeById(G.nodeId);
  return cur ? cur.next.map(nodeById).filter(Boolean) : [];
}

// ---------- combat ----------
function foeGroup(nodeType, floor) {
  if (nodeType === 'boss') return ['king'];
  if (nodeType === 'elite') return [pick(['revenant', 'golem'])];
  const early = [['imp'], ['toad'], ['bat', 'bat'], ['imp', 'moth'], ['moth', 'moth']];
  const mid = [['knight'], ['witch', 'imp'], ['toad', 'moth'], ['knight', 'bat'], ['witch'], ['imp', 'bat']];
  const late = [['knight', 'witch'], ['knight', 'moth'], ['witch', 'moth'], ['toad', 'knight']];
  return pick(floor <= 3 ? early : floor <= 6 ? mid : late);
}
function makeFoe(id, floor) {
  const base = FOES[id];
  const hpMul = (1 + floor * 0.02) * (1 + G.asc * 0.10);
  const hp = Math.round(base.hp * hpMul * (0.92 + rnd() * 0.16));
  const f = { id, name: base.name, icon: base.icon, hp, maxhp: hp, block: 0, strength: 0,
              weak: 0, vuln: 0, poison: 0, elite: !!base.elite, boss: !!base.boss,
              moves: base.moves, moveIdx: ri(0, base.moves.length - 1), intent: null, enraged: false, key: 'foe' + uidSeq++ };
  f.intent = f.moves[f.moveIdx];
  return f;
}
function startCombat(node) {
  const foes = foeGroup(node.type, node.floor).map(id => makeFoe(id, node.floor));
  C = {
    node, foes, turn: 0, energy: 0, maxEnergy: 3 + (hasRelic('suncap') ? 1 : 0),
    block: hasRelic('ironbark') ? 6 : 0, strength: hasRelic('mightcap') ? 1 : 0,
    thorns: hasRelic('thorncap') ? 3 : 0, regen: 0, weak: 0, vuln: 0, poison: 0,
    drawPile: shuffle(G.deck.map(c => ({ ...c }))), hand: [], discard: [], exhaust: [],
    busy: false, over: false,
  };
  screen = 'combat'; selected = null;
  log(node.type === 'boss' ? 'The Pale King rises from his throne of rot.' :
      node.type === 'elite' ? 'Something old and angry blocks the path…' : 'The grove stirs. Fight!');
  beginTurn(true);
}
function foesAlive() { return C.foes.filter(f => f.hp > 0); }
function beginTurn(first) {
  C.turn++; G.turns++;
  if (!first) C.block = 0;
  if (C.regen > 0) healHero(C.regen, true);
  if (C.poison > 0) { hurtHero(C.poison, true); C.poison--; if (checkEnd()) return; }
  if (hasRelic('embercap')) foesAlive().forEach(f => rawDamage(f, 2));
  if (checkEnd()) return;
  C.energy = C.maxEnergy;
  drawCards(5 + (first && hasRelic('swiftcap') ? 1 : 0));
  sfx.turn(); render();
}
function drawCards(n) {
  for (let i = 0; i < n; i++) {
    if (!C.drawPile.length) {
      if (!C.discard.length) return;
      C.drawPile = shuffle(C.discard); C.discard = [];
    }
    if (C.hand.length < 10) C.hand.push(C.drawPile.pop());
  }
}
function gainBlock(n) { C.block += n; sfx.block(); floater('hero', '+' + n + ' 🛡', 'blk'); }
function healHero(n, quiet) {
  const before = G.hp; G.hp = Math.min(G.maxhp, G.hp + n);
  if (G.hp > before) { if (!quiet) sfx.heal(); floater('hero', '+' + (G.hp - before) + ' HP', 'heal'); }
}
function hurtHero(n, pierce) {
  let dmg = n;
  if (!pierce && C && C.vuln > 0) dmg = Math.floor(dmg * 1.5);
  if (!pierce && C && C.block > 0) { const absorbed = Math.min(C.block, dmg); C.block -= absorbed; dmg -= absorbed; }
  if (dmg > 0) { G.hp -= dmg; sfx.hurt(); floater('hero', '-' + dmg, 'hurt'); shakeEl('hero'); }
  else floater('hero', 'Blocked!', 'blk');
}
function addStatus(f, kind, n) { f[kind] += n; log(`${f.name}: +${n} ${kind === 'vuln' ? 'Vulnerable' : kind === 'weak' ? 'Weak' : 'Poison'}.`); }
function hitFoe(f, base) {
  if (!f || f.hp <= 0) return;
  let dmg = base + C.strength;
  if (C.weak > 0) dmg = Math.floor(dmg * 0.75);
  if (f.vuln > 0) dmg = Math.floor(dmg * 1.5);
  rawDamage(f, Math.max(0, dmg));
}
function rawDamage(f, dmg) {
  if (f.hp <= 0) return;
  let d = dmg;
  if (f.block > 0) { const a = Math.min(f.block, d); f.block -= a; d -= a; }
  f.hp -= d;
  sfx.hit(); floater(f.key, d > 0 ? '-' + d : 'Blocked!', d > 0 ? 'hurt' : 'blk'); shakeEl(f.key);
  if (f.hp <= 0) { G.kills++; log(f.name + ' crumbles into mulch.'); }
  if (f.boss && !f.enraged && f.hp > 0 && f.hp <= f.maxhp / 2) {
    f.enraged = true; f.strength += 3; log('The Pale King ENRAGES! +3 Strength.');
  }
}
function checkEnd() {
  if (!C || C.over) return true;
  if (G.hp <= 0) { C.over = true; screen = 'defeat'; sfx.lose(); saveBest(false); render(); return true; }
  if (foesAlive().length === 0) {
    C.over = true;
    if (C.node.type === 'boss') { screen = 'victory'; sfx.win(); saveBest(true); render(); }
    else setTimeout(() => rewardScreen(), 650);
    return true;
  }
  return false;
}
function playCard(handIdx, target) {
  if (!C || C.busy || C.over) return;
  const card = C.hand[handIdx]; if (!card) return;
  const def = CARDS[card.id];
  if (def.type === 'status' || def.cost > C.energy) { tone(160, 0.12, 'square', 0.06); return; }
  if (def.target && !target) {
    if (foesAlive().length === 1) target = foesAlive()[0];
    else { selected = handIdx; sfx.card(); render(); return; }
  }
  C.energy -= def.cost;
  C.hand.splice(handIdx, 1);
  selected = null; G.cardsPlayed++;
  sfx.card();
  def.play(card, target, card.up);
  if (def.exhaust || def.type === 'power') C.exhaust.push(card); else C.discard.push(card);
  if (!checkEnd()) render();
}
function usePotion(i) {
  if (!C || C.busy || C.over || !G.potions[i]) return;
  const p = POTIONS[G.potions[i]]; G.potions.splice(i, 1);
  log('You quaff the ' + p.name + '.'); sfx.heal(); p.use();
  if (!checkEnd()) render();
}
function endTurn() {
  if (!C || C.busy || C.over) return;
  C.busy = true; selected = null;
  C.discard.push(...C.hand); C.hand = [];
  render();
  const queue = foesAlive();
  let i = 0;
  const step = () => {
    if (checkEnd()) return;
    if (i >= queue.length) {
      C.busy = false;
      for (const f of C.foes) { if (f.weak > 0) f.weak--; if (f.vuln > 0) f.vuln--; }
      if (C.weak > 0) C.weak--; if (C.vuln > 0) C.vuln--;
      beginTurn(false); return;
    }
    const f = queue[i++];
    if (f.hp <= 0) { step(); return; }
    if (f.poison > 0) { rawDamage(f, f.poison); f.poison--; if (f.hp <= 0) { render(); setTimeout(step, 420); return; } }
    f.block = 0;
    const m = f.intent;
    if (m.kind === 'atk') {
      const per = Math.max(0, Math.floor((m.amt + f.strength + G.asc) * (f.weak > 0 ? 0.75 : 1)));
      for (let h = 0; h < (m.hits || 1); h++) {
        hurtHero(per);
        if (C.thorns > 0 && f.hp > 0) rawDamage(f, C.thorns);
      }
      if (m.vuln) C.vuln += m.vuln;
      if (m.weak) C.weak += m.weak;
      log(`${f.name} strikes for ${per}${m.hits > 1 ? '×' + m.hits : ''}.`);
    } else if (m.kind === 'def') { f.block += m.amt; if (m.str) f.strength += m.str; log(`${f.name} braces behind bark.`); sfx.block(); }
    else if (m.kind === 'buff') { f.strength += m.str; log(`${f.name} uses ${m.label}: +${m.str} Strength.`); }
    else if (m.kind === 'debuff') { if (m.weak) C.weak += m.weak; if (m.vuln) C.vuln += m.vuln; log(`${f.name} casts ${m.label}!`); }
    else if (m.kind === 'poison') { C.poison += m.amt; if (m.def) f.block += m.def; log(`${f.name} sprays poison (${m.amt}).`); }
    else if (m.kind === 'rot') { C.discard.push(inst('rot')); f.block += m.amt; log(`${f.name} sows Spore Rot into your deck!`); }
    f.moveIdx = (f.moveIdx + 1) % f.moves.length;
    f.intent = f.moves[f.moveIdx];
    render();
    if (!checkEnd()) setTimeout(step, 560);
  };
  setTimeout(step, 420);
}

// ---------- rewards / nodes ----------
let pendingReward = null;
function rewardScreen() {
  const node = C.node;
  let gold = node.type === 'elite' ? ri(38, 55) : ri(14, 26);
  if (hasRelic('goldcap')) gold = Math.round(gold * 1.25);
  G.gold += gold; sfx.gold();
  G.hp = Math.min(G.maxhp, G.hp + 4); // the grove mends its warden a little after every fight
  if (hasRelic('healcap')) healHero(3, true);
  const choices = [];
  while (choices.length < 3) {
    const r = rnd();
    const pool = REWARD_POOL.filter(id => CARDS[id].rarity === (r < 0.55 ? 'common' : r < 0.88 ? 'uncommon' : 'rare'));
    const id = pick(pool.length ? pool : REWARD_POOL);
    if (!choices.includes(id)) choices.push(id);
  }
  let relic = null;
  if (node.type === 'elite') { const left = Object.keys(RELICS).filter(id => !hasRelic(id)); if (left.length) relic = pick(left); }
  let potion = null;
  if (rnd() < 0.35 && G.potions.length < 2) potion = pick(Object.keys(POTIONS));
  pendingReward = { gold, choices, relic, potion, taken: false };
  screen = 'reward'; render();
}
function grantRelic(id) {
  G.relics.push(id);
  if (id === 'sporeheart') { G.maxhp += 10; G.hp = Math.min(G.maxhp, G.hp + 10); }
  log('Relic claimed: ' + RELICS[id].name + ' — ' + RELICS[id].text);
}
function enterNode(node) {
  G.floor = node.floor; G.nodeId = node.id; node.done = true;
  if (node.type === 'fight' || node.type === 'elite' || node.type === 'boss') startCombat(node);
  else if (node.type === 'rest') { screen = 'rest'; render(); }
  else if (node.type === 'shop') { openShop(); }
  else if (node.type === 'event') { openEvent(); }
}
function backToMap() { screen = 'map'; C = null; pendingReward = null; render(); }

// shop
let shop = null;
function price(base) { return Math.round(base * (hasRelic('shopcap') ? 0.8 : 1)); }
function openShop() {
  const cards = [];
  while (cards.length < 3) { const id = pick(REWARD_POOL); if (!cards.some(c => c.id === id)) cards.push({ id, cost: price(CARDS[id].rarity === 'rare' ? 150 : CARDS[id].rarity === 'uncommon' ? 95 : 55) + ri(-6, 8), sold: false }); }
  const left = Object.keys(RELICS).filter(id => !hasRelic(id));
  shop = { cards, relic: left.length ? { id: pick(left), cost: price(160), sold: false } : null,
           potion: { id: pick(Object.keys(POTIONS)), cost: price(45), sold: false },
           removeCost: price(75), removed: false };
  screen = 'shop'; render();
}

// events
let currentEvent = null;
const EVENTS = [
  { title: 'The Singing Stump', icon: '🪵', text: 'An ancient stump hums a tune older than the grove. Its rings glow where your hand hovers.',
    choices: [
      { label: 'Sing along', sub: 'Heal 14 HP', fn: () => { G.hp = Math.min(G.maxhp, G.hp + 14); return 'The harmony knits you whole. +14 HP.'; } },
      { label: 'Carve out the heartwood', sub: 'Gain 70 gold, lose 6 HP', fn: () => { G.gold += 70; G.hp -= 6; return 'Rich, resinous, and it stings. +70 gold, −6 HP.'; } }] },
  { title: 'A Merchant of Moths', icon: '🦋', text: 'A moth in a velvet coat bows. "Memories for merchandise, Warden. Fair rates, mostly."',
    choices: [
      { label: 'Trade a memory', sub: 'Remove a card from your deck', fn: () => { overlay = { pick: 'remove', then: 'eventDone' }; return null; } },
      { label: 'Buy a bottled dawn', sub: 'Pay 40 gold, gain a random potion', fn: () => { if (G.gold < 40) return 'You cannot afford dawn today.'; G.gold -= 40; if (G.potions.length < 2) G.potions.push(pick(Object.keys(POTIONS))); return 'It tastes of sunrise.'; } },
      { label: 'Walk on', sub: 'Nothing happens', fn: () => 'The moth shrugs with all six arms.' }] },
  { title: 'The Drowned Shrine', icon: '⛩️', text: 'Black water laps a shrine to a forgotten saint of spores. Something glints below the surface.',
    choices: [
      { label: 'Dive for the glint', sub: 'Gain a random relic, lose 8 HP', fn: () => { G.hp -= 8; const left = Object.keys(RELICS).filter(id => !hasRelic(id)); if (left.length) grantRelic(pick(left)); return 'Cold, dark — and worth it. −8 HP.'; } },
      { label: 'Pray', sub: 'Upgrade a random card', fn: () => { const up = G.deck.filter(c => !c.up && CARDS[c.id].type !== 'status'); if (up.length) { const c = pick(up); c.up = true; return CARDS[c.id].name + ' blooms into its greater form.'; } return 'The saint is silent.'; } }] },
  { title: 'Fairy Ring', icon: '🍄', text: 'A perfect ring of pale mushrooms. Inside, the air tastes of lightning and honey.',
    choices: [
      { label: 'Step inside', sub: 'Gain a random rare card', fn: () => { const rare = REWARD_POOL.filter(id => CARDS[id].rarity === 'rare'); const id = pick(rare); G.deck.push(inst(id)); return 'The ring gifts you ' + CARDS[id].name + '.'; } },
      { label: 'Eat a mushroom', sub: 'Heal 8 or lose 8 HP (coin flip)', fn: () => { if (rnd() < 0.5) { G.hp = Math.min(G.maxhp, G.hp + 8); return 'Honey and warmth. +8 HP.'; } G.hp -= 8; return 'Lightning. Definitely lightning. −8 HP.'; } }] },
];
function openEvent() { currentEvent = { ...pick(EVENTS), result: null }; screen = 'event'; render(); }

function saveBest(won) {
  try {
    const best = JSON.parse(localStorage.getItem('sporebound-best') || '{"wins":0,"bestFloor":-1}');
    if (won) best.wins++;
    best.bestFloor = Math.max(best.bestFloor, G.floor);
    localStorage.setItem('sporebound-best', JSON.stringify(best));
  } catch (e) { /* private mode */ }
}

// ---------- rendering ----------
const app = $('#app');
function cardHtml(card, attrs) {
  const def = CARDS[card.id];
  return `<div class="card ${def.type} ${def.rarity}" ${attrs || ''} title="${esc(def.name)}">
    <div class="cost">${def.cost > 90 ? '—' : def.cost}</div>
    <div class="cname">${esc(def.name)}${card.up ? ' +' : ''}</div>
    <div class="art">${def.icon}</div>
    <div class="ctype">${def.type}</div>
    <div class="ctext">${esc(def.text(card.up))}</div>
    <div class="rarity">${def.rarity}</div></div>`;
}
function statusPills(o, isHero) {
  const out = [];
  if (o.block > 0) out.push(`<span class="st block">🛡 ${o.block} Block</span>`);
  if (o.strength > 0) out.push(`<span class="st good">💪 ${o.strength} Str</span>`);
  if (o.thorns > 0) out.push(`<span class="st good">🌵 ${o.thorns} Thorns</span>`);
  if (o.regen > 0) out.push(`<span class="st good">💚 Regen ${o.regen}</span>`);
  if (o.poison > 0) out.push(`<span class="st bad">🧪 Poison ${o.poison}</span>`);
  if (o.vuln > 0) out.push(`<span class="st bad">💥 Vuln ${o.vuln}</span>`);
  if (o.weak > 0) out.push(`<span class="st bad">🌀 Weak ${o.weak}</span>`);
  return out.join('');
}
function topbar() {
  if (!G) return '';
  return `<div class="topbar">
    <span class="logo">🍄 Sporebound Court</span>
    <span class="pill">Floor <b>${Math.max(0, G.floor + 1)} / 9</b></span>
    <div class="hpbar"><div style="width:${Math.max(0, G.hp / G.maxhp * 100)}%"></div><span>❤ ${Math.max(0, G.hp)} / ${G.maxhp}</span></div>
    <span class="pill">🪙 <b>${G.gold}</b> gold</span>
    <span class="pill">Ascension <b>${G.asc}</b></span>
    <div class="relicbar">${G.relics.map(id => `<div class="relic" title="${esc(RELICS[id].name)}: ${esc(RELICS[id].text)}">${RELICS[id].icon}</div>`).join('')}</div>
    <span class="spacer"></span>
    <button class="iconbtn" id="deckbtn">🂠 Deck (${G.deck.length})</button>
    <button class="iconbtn" id="mutebtn">${muted ? '🔇' : '🔊'}</button>
  </div>`;
}
function render() {
  let html = '';
  if (screen === 'title') html = titleHtml();
  else if (screen === 'map') html = topbar() + mapHtml();
  else if (screen === 'combat') html = topbar() + combatHtml();
  else if (screen === 'reward') html = topbar() + rewardHtml();
  else if (screen === 'rest') html = topbar() + restHtml();
  else if (screen === 'shop') html = topbar() + shopHtml();
  else if (screen === 'event') html = topbar() + eventHtml();
  else if (screen === 'victory' || screen === 'defeat') html = endHtml(screen === 'victory');
  if (overlay) html += overlayHtml();
  app.innerHTML = html;
  bind();
}
function titleHtml() {
  let best = '';
  try { const b = JSON.parse(localStorage.getItem('sporebound-best') || 'null'); if (b) best = `<div class="howto">Crowns claimed: <b>${b.wins}</b> · Deepest floor reached: <b>${b.bestFloor + 1}</b></div>`; } catch (e) {}
  return `<div class="center">
    <div style="font-size:64px">🍄👑🌲</div>
    <h1 class="title">Sporebound Court</h1>
    <p class="subtitle">A roguelike deckbuilder. Climb nine floors of the Hollow Grove, grow a deck of thorns and spores, and dethrone the Pale Mycelium King.</p>
    <div class="ascrow">${[0, 1, 2, 3].map(a => `<button class="asc ${ascension === a ? 'on' : ''}" data-asc="${a}">Ascension ${a}${a === 0 ? ' · Normal' : a === 1 ? ' · Tougher foes' : a === 2 ? ' · Foes hit harder' : ' · The King rages'}</button>`).join('')}</div>
    <button class="bigbtn" id="startbtn">🌱 Begin the Climb</button>
    <p class="howto"><b>How to play:</b> pick a glowing node on the map — fights, elites, rests, shops and strange events.
    In combat you have <b>3 Energy</b> a turn and draw <b>5 cards</b>. Click a card, then a foe if it needs a target.
    Watch each foe's <b>intent</b> above its head. Block fades each turn; Poison ticks; Vulnerable and Weak swing the math.
    Win fights to draft new cards, claim relics from elites, and keep your HP — it does not refill between floors.
    Keys: <b>1–9</b> cards · <b>Space</b> end turn · <b>D</b> deck · <b>M</b> mute.</p>
    ${best}</div>`;
}
function mapHtml() {
  const avail = availableNodes().map(n => n.id);
  const pos = n => ({ x: n.x * 100, y: 93 - n.floor * 10.6 });
  let lines = '';
  for (const row of G.map) for (const n of row) for (const nid of n.next) {
    const a = pos(n), b = pos(nodeById(nid));
    const live = avail.includes(nid) && (G.floor < 0 || n.id === G.nodeId);
    lines += `<line x1="${a.x}%" y1="${a.y}%" x2="${b.x}%" y2="${b.y}%" stroke="${live ? '#ffd97a' : '#57d97755'}" stroke-width="${live ? 3 : 2}" stroke-dasharray="5 6"/>`;
  }
  const icons = { fight: '⚔️', elite: '💀', rest: '🔥', shop: '🛒', event: '❓', boss: '👑' };
  const labels = { fight: 'Fight', elite: 'Elite', rest: 'Rest', shop: 'Shop', event: 'Event', boss: 'The King' };
  let nodes = '';
  for (const row of G.map) for (const n of row) {
    const p = pos(n), isAvail = avail.includes(n.id);
    nodes += `<button class="node ${n.type} ${n.done ? 'done' : ''} ${n.id === G.nodeId ? 'here' : ''} ${isAvail ? 'avail' : ''}"
      style="left:${p.x}%;top:${p.y}%" ${isAvail ? `data-node="${n.id}"` : 'disabled'} title="${labels[n.type]} — floor ${n.floor + 1}">${icons[n.type]}<small>${labels[n.type]}</small></button>`;
  }
  return `<div class="stage"><div class="maphead">🌲 The Hollow Grove 🌲</div>
    <div class="mapsub">${esc(logLine)} &nbsp;·&nbsp; Deck: ${G.deck.length} cards · Relics: ${G.relics.length} · Potions: ${G.potions.length}</div>
    <div class="mapwrap"><svg>${lines}</svg>${nodes}</div></div>`;
}
function combatHtml() {
  const foes = C.foes.map(f => {
    if (f.hp <= 0) return `<div class="foe" style="opacity:.25"><div class="figure">🍂</div><div class="ename">${esc(f.name)}</div></div>`;
    const targetable = selected !== null;
    return `<div class="foe ${f.boss ? 'boss' : ''} ${targetable ? 'targetable' : ''}" id="${f.key}" data-foe="${f.key}">
      <div><span class="intent ${intentCalm(f) ? 'calm' : ''}" title="Intent: what this foe will do">${intentText(f)}</span></div>
      <div class="figure">${f.icon}</div>
      <div class="ename">${esc(f.name)}${f.elite ? ' ★' : ''}</div>
      <div class="ehp"><div style="width:${Math.max(0, f.hp / f.maxhp * 100)}%"></div><span>❤ ${f.hp} / ${f.maxhp}</span></div>
      <div class="statuses">${statusPills(f)}</div></div>`;
  }).join('');
  const hand = C.hand.map((card, i) => {
    const def = CARDS[card.id];
    const playable = !C.busy && def.type !== 'status' && def.cost <= C.energy;
    const rot = (i - (C.hand.length - 1) / 2) * 2.4;
    return cardHtml(card, `data-hand="${i}" style="transform:rotate(${rot}deg)" class-extra=""`)
      .replace('class="card', `class="card ${playable ? '' : 'unplayable'} ${selected === i ? 'sel' : ''}`);
  }).join('');
  return `<div class="stage">
    <div class="arena"><div class="ground"></div>
      <div class="banner">${C.node.type === 'boss' ? '👑 The Pale Mycelium King 👑' : C.node.type === 'elite' ? '★ Elite ★' : '⚔ Floor ' + (C.node.floor + 1) + ' ⚔'}</div>
      <div class="log">${esc(logLine)}</div>
      <div class="hero" id="hero"><div class="figure">🧝</div>
        <div class="ename">Warden of the Grove</div>
        <div class="ehp"><div style="width:${Math.max(0, G.hp / G.maxhp * 100)}%"></div><span>❤ ${Math.max(0, G.hp)} / ${G.maxhp}</span></div>
        <div class="statuses">${statusPills(C, true)}</div></div>
      <div class="foes">${foes}</div>
    </div>
    <div class="handbar">
      <div class="energy"><div><b>${C.energy}</b><br><small>/ ${C.maxEnergy} ENERGY</small></div></div>
      <div class="potions">${G.potions.map((p, i) => `<button class="potion" data-potion="${i}" title="${esc(POTIONS[p].name)}: ${esc(POTIONS[p].text)}" ${C.busy ? 'disabled' : ''}>${POTIONS[p].icon}</button>`).join('')}</div>
      <div class="pile draw"><div>Draw pile<b>${C.drawPile.length}</b></div></div>
      <div class="pile exh"><div>Exhaust<b>${C.exhaust.length}</b></div></div>
      <div class="pile disc"><div>Discard<b>${C.discard.length}</b></div></div>
      <button class="endturn" id="endturn" ${C.busy ? 'disabled' : ''}>${C.busy ? 'Foes act…' : 'End Turn ⏎'}</button>
      <div class="hand">${hand}</div>
      <div class="keyhint">Turn ${C.turn} · click a card${selected !== null ? ', then click a foe' : ''} · keys 1–9 · Space = end turn</div>
    </div></div>`;
}
function rewardHtml() {
  const r = pendingReward;
  return `<div class="stage"><div class="center"><div class="panel">
    <h2>🏆 Victory!</h2>
    <p>You gain <b style="color:#ffd97a">🪙 ${r.gold} gold</b>${r.potion ? ` and a <b>${POTIONS[r.potion].icon} ${POTIONS[r.potion].name}</b>` : ''}.
    ${r.relic ? `<br>The elite drops a relic: <b>${RELICS[r.relic].icon} ${RELICS[r.relic].name}</b> — ${RELICS[r.relic].text}` : ''}
    <br>Choose a card to add to your deck:</p>
    <div class="choices">${r.choices.map((id, i) => cardHtml(inst(id), `data-reward="${i}"`)).join('')}</div>
    <div class="choices"><button class="choicebtn" id="skipreward">Skip the card<small>A lean deck is a sharp deck</small></button></div>
  </div></div></div>`;
}
function restHtml() {
  const heal = Math.round(G.maxhp * 0.4);
  return `<div class="stage"><div class="center"><div class="panel">
    <h2>🔥 A Quiet Clearing</h2>
    <p>Fireflies drift over soft moss. For once, nothing is trying to eat you. (HP ${G.hp} / ${G.maxhp})</p>
    <div class="choices">
      <button class="choicebtn" id="restheal">😴 Rest<small>Heal ${heal} HP</small></button>
      <button class="choicebtn" id="restupgrade">🔨 Tend your deck<small>Upgrade one card permanently</small></button>
    </div></div></div></div>`;
}
function shopHtml() {
  const s = shop;
  return `<div class="stage"><div class="center"><div class="panel">
    <h2>🛒 The Toadstool Market</h2>
    <p>"Fine wares, Warden! No refunds, no questions." &nbsp;·&nbsp; You carry <b style="color:#ffd97a">🪙 ${G.gold}</b></p>
    <div class="shopgrid">
      ${s.cards.map((c, i) => `<div class="shopitem">${cardHtml(inst(c.id), '')}
        <div class="price">${c.sold ? 'SOLD' : '🪙 ' + c.cost}</div>
        <button class="iconbtn" data-buycard="${i}" ${c.sold || G.gold < c.cost ? 'disabled' : ''}>Buy</button></div>`).join('')}
      ${s.relic ? `<div class="shopitem"><div class="card rare"><div class="cname">${esc(RELICS[s.relic.id].name)}</div>
        <div class="art">${RELICS[s.relic.id].icon}</div><div class="ctype">relic</div>
        <div class="ctext">${esc(RELICS[s.relic.id].text)}</div><div class="rarity">relic</div></div>
        <div class="price">${s.relic.sold ? 'SOLD' : '🪙 ' + s.relic.cost}</div>
        <button class="iconbtn" id="buyrelic" ${s.relic.sold || G.gold < s.relic.cost ? 'disabled' : ''}>Buy</button></div>` : ''}
    </div>
    <div class="choices">
      <button class="choicebtn" id="buypotion" ${s.potion.sold || G.gold < s.potion.cost || G.potions.length >= 2 ? 'disabled' : ''}>${POTIONS[s.potion.id].icon} ${POTIONS[s.potion.id].name}<small>${POTIONS[s.potion.id].text} · 🪙 ${s.potion.cost}${G.potions.length >= 2 ? ' · potion belt full' : ''}</small></button>
      <button class="choicebtn" id="shopremove" ${s.removed || G.gold < s.removeCost ? 'disabled' : ''}>✂️ Card removal<small>Remove one card from your deck · 🪙 ${s.removeCost}</small></button>
      <button class="choicebtn" id="leaveshop">🚶 Leave<small>Back to the map</small></button>
    </div></div></div></div>`;
}
function eventHtml() {
  const e = currentEvent;
  return `<div class="stage"><div class="center"><div class="panel">
    <div style="font-size:58px">${e.icon}</div>
    <h2>${esc(e.title)}</h2><p>${esc(e.text)}</p>
    ${e.result !== null
      ? `<p style="margin-top:14px;font-style:italic">${esc(e.result)}</p>
         <div class="choices"><button class="bigbtn" id="eventleave">Continue →</button></div>`
      : `<div class="choices">${e.choices.map((c, i) => `<button class="choicebtn" data-event="${i}">${esc(c.label)}<small>${esc(c.sub)}</small></button>`).join('')}</div>`}
  </div></div></div>`;
}
function endHtml(won) {
  const mins = Math.max(1, Math.round((Date.now() - G.started) / 60000));
  return `<div class="center">
    <div style="font-size:84px">${won ? '👑🍄🎉' : '🍂💀🍂'}</div>
    <h1 class="title" style="font-size:58px">${won ? 'The Court Is Yours' : 'Mulch, at Last'}</h1>
    <p class="subtitle">${won
      ? 'The Pale King crumbles, and a thousand pale caps bow as sunlight returns to the Hollow Grove. The Sporebound Court has a new sovereign: you.'
      : 'The grove claims another warden. Your spores drift on the wind, dreaming of the next climb.'}</p>
    <div class="stats">
      <div><b>${G.floor + 1} / 9</b>Floor reached</div>
      <div><b>${G.kills}</b>Foes felled</div>
      <div><b>${G.deck.length}</b>Cards in deck</div>
      <div><b>${G.relics.length}</b>Relics</div>
      <div><b>${G.cardsPlayed}</b>Cards played</div>
      <div><b>${mins} min</b>Run time</div>
    </div>
    <button class="bigbtn" id="againbtn">🌱 Climb Again</button>
    <p class="howto">Ascension ${G.asc} · ${won ? 'Try a higher Ascension for a sterner grove.' : 'Tip: draft Block and Poison early; save potions for elites.'}</p>
  </div>`;
}
function overlayHtml() {
  const picking = overlay && overlay.pick;
  const cards = G.deck.map((card, i) => {
    const dis = picking === 'upgrade' && (card.up || CARDS[card.id].type === 'status');
    return cardHtml(card, picking ? `data-pick="${i}" style="${dis ? 'opacity:.4' : ''}"` : '');
  }).join('');
  return `<div class="overlay"><div class="panel" style="width:min(980px,96vw)">
    <h2>${picking === 'upgrade' ? '🔨 Choose a card to upgrade' : picking === 'remove' ? '✂️ Choose a card to remove' : '🂠 Your Deck (' + G.deck.length + ')'}</h2>
    <div class="deckgrid">${cards}</div>
    <div class="choices"><button class="choicebtn" id="closeoverlay">${picking ? 'Cancel' : 'Close (Esc)'}</button></div>
  </div></div>`;
}

// floating combat text + shake (DOM effects over the rendered scene)
function floater(targetId, text, cls) {
  requestAnimationFrame(() => {
    const el = document.getElementById(targetId); if (!el) return;
    const r = el.getBoundingClientRect(), f = document.createElement('div');
    f.className = 'floater ' + (cls || ''); f.textContent = text;
    f.style.left = (r.left + r.width / 2 - 30 + Math.random() * 40) + 'px';
    f.style.top = (r.top + 30) + 'px';
    document.body.appendChild(f); setTimeout(() => f.remove(), 1100);
  });
}
function shakeEl(id) {
  requestAnimationFrame(() => {
    const el = document.getElementById(id); if (!el) return;
    el.classList.remove('shake'); void el.offsetWidth; el.classList.add('shake');
  });
}

// ---------- input ----------
function bind() {
  const on = (sel, fn) => { const el = $(sel); if (el) el.addEventListener('click', fn); };
  document.querySelectorAll('[data-asc]').forEach(b => b.addEventListener('click', () => { ascension = +b.dataset.asc; sfx.card(); render(); }));
  on('#startbtn', () => { sfx.win(); newRun(ascension); });
  on('#againbtn', () => { G = null; screen = 'title'; render(); });
  on('#deckbtn', () => { overlay = 'deck'; render(); });
  on('#mutebtn', () => { muted = !muted; render(); });
  on('#closeoverlay', () => {
    const was = overlay; overlay = null;
    if (was && was.then === 'rest') { screen = 'rest'; }
    render();
  });
  document.querySelectorAll('[data-node]').forEach(b => b.addEventListener('click', () => { sfx.card(); enterNode(nodeById(b.dataset.node)); }));
  document.querySelectorAll('[data-hand]').forEach(el => el.addEventListener('click', () => playCard(+el.dataset.hand, null)));
  document.querySelectorAll('[data-foe]').forEach(el => el.addEventListener('click', () => {
    if (selected === null) return;
    const foe = C.foes.find(f => f.key === el.dataset.foe);
    if (foe && foe.hp > 0) playCard(selected, foe);
  }));
  document.querySelectorAll('[data-potion]').forEach(b => b.addEventListener('click', () => usePotion(+b.dataset.potion)));
  on('#endturn', endTurn);
  document.querySelectorAll('[data-reward]').forEach(el => el.addEventListener('click', () => {
    const r = pendingReward; if (r.taken) return; r.taken = true;
    G.deck.push(inst(r.choices[+el.dataset.reward]));
    if (r.relic) grantRelic(r.relic);
    if (r.potion && G.potions.length < 2) G.potions.push(r.potion);
    sfx.gold(); log('Card added to your deck. Onward, Warden.'); backToMap();
  }));
  on('#skipreward', () => {
    const r = pendingReward;
    if (r.relic) grantRelic(r.relic);
    if (r.potion && G.potions.length < 2) G.potions.push(r.potion);
    log('You travel light. Onward, Warden.'); backToMap();
  });
  on('#restheal', () => { const h = Math.round(G.maxhp * 0.4); G.hp = Math.min(G.maxhp, G.hp + h); sfx.heal(); log(`You rest and recover ${h} HP.`); backToMap(); });
  on('#restupgrade', () => { overlay = { pick: 'upgrade', then: 'map' }; render(); });
  document.querySelectorAll('[data-buycard]').forEach(b => b.addEventListener('click', () => {
    const c = shop.cards[+b.dataset.buycard];
    if (c.sold || G.gold < c.cost) return;
    G.gold -= c.cost; c.sold = true; G.deck.push(inst(c.id)); sfx.gold(); render();
  }));
  on('#buyrelic', () => { const r = shop.relic; if (!r || r.sold || G.gold < r.cost) return; G.gold -= r.cost; r.sold = true; grantRelic(r.id); sfx.gold(); render(); });
  on('#buypotion', () => { const p = shop.potion; if (p.sold || G.gold < p.cost || G.potions.length >= 2) return; G.gold -= p.cost; p.sold = true; G.potions.push(p.id); sfx.gold(); render(); });
  on('#shopremove', () => { overlay = { pick: 'remove', then: 'shop' }; render(); });
  on('#leaveshop', () => { log('The toadstool merchant waves a tiny hat.'); backToMap(); });
  document.querySelectorAll('[data-event]').forEach(b => b.addEventListener('click', () => {
    const res = currentEvent.choices[+b.dataset.event].fn();
    if (res === null) { render(); return; }  // a card-pick overlay opened
    currentEvent.result = res;
    if (G.hp <= 0) { screen = 'defeat'; sfx.lose(); saveBest(false); }
    render();
  }));
  on('#eventleave', () => { log('The grove path winds onward.'); backToMap(); });
  document.querySelectorAll('[data-pick]').forEach(el => el.addEventListener('click', () => {
    const i = +el.dataset.pick, card = G.deck[i], mode = overlay.pick, then = overlay.then;
    if (mode === 'upgrade') { if (card.up || CARDS[card.id].type === 'status') return; card.up = true; overlay = null; sfx.heal(); log(CARDS[card.id].name + ' upgraded!'); backToMap(); }
    else if (mode === 'remove') {
      G.deck.splice(i, 1); overlay = null; sfx.card();
      if (then === 'shop') { G.gold -= shop.removeCost; shop.removed = true; screen = 'shop'; render(); }
      else if (then === 'eventDone') { currentEvent.result = 'A memory flutters away on moth wings. The card is gone.'; screen = 'event'; render(); }
      else backToMap();
    }
  }));
}
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') { if (overlay) { overlay = null; render(); } else if (selected !== null) { selected = null; render(); } return; }
  if (e.key === 'm' || e.key === 'M') { muted = !muted; render(); return; }
  if ((e.key === 'd' || e.key === 'D') && G && screen !== 'title') { overlay = overlay ? null : 'deck'; render(); return; }
  if (screen === 'title' && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); newRun(ascension); return; }
  if (screen !== 'combat' || overlay) return;
  if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); endTurn(); return; }
  const n = parseInt(e.key, 10);
  if (n >= 1 && n <= 9 && C.hand[n - 1]) playCard(n - 1, null);
});

// ---------- screenshot staging (?shot=...&seed=...) ----------
// Deterministic mid-run scenes so the entry screenshots show real gameplay:
// a hand with energy and intents, the branching map, a card draft, the boss.
function stageShot(kind) {
  seedState = (parseInt(params.get('seed') || '7', 10) * 2654435761) >>> 0;
  newRun(1);
  G.gold = 148; G.hp = 54; G.relics = ['ironbark', 'swiftcap', 'embercap'];
  G.deck.push(inst('cloud'), inst('volley', true), inst('might'), inst('canopy'), inst('dart', true));
  G.potions = ['heal', 'bomb'];
  if (kind === 'map') {
    G.floor = 3; G.nodeId = G.map[3][0].id; G.map[3][0].done = true;
    for (let f = 0; f < 3; f++) G.map[f][0].done = true;
    log('Floor 5 awaits: an elite guards the rich path, a rest site the safe one.');
    screen = 'map'; render(); return;
  }
  if (kind === 'reward') {
    G.floor = 4; G.nodeId = G.map[4][0].id;
    pendingReward = { gold: 46, choices: ['cloud', 'might', 'harvest'], relic: 'suncap', potion: 'energy', taken: false };
    screen = 'reward'; render(); return;
  }
  const node = kind === 'boss' ? G.map[8][0] : { id: 'shot', floor: 3, type: 'fight', x: 0.5, next: [] };
  if (kind === 'boss') { G.floor = 8; G.nodeId = node.id; G.hp = 47; G.relics.push('suncap', 'thorncap'); }
  else { G.floor = 3; G.nodeId = G.map[3][0].id; }
  startCombat(node);
  if (kind !== 'boss') {
    // a lively mid-fight: poison ticking, block up, one foe already wounded
    C.foes[0].poison = 4; C.foes[0].hp = Math.max(6, C.foes[0].hp - 11);
    if (C.foes[1]) C.foes[1].vuln = 2;
    C.block = 9; C.strength = 1;
    C.hand = [inst('strike'), inst('cloud'), inst('defend'), inst('volley', true), inst('bash')];
    log('Poison ticks, thorns ready — spend your 3 Energy wisely, Warden.');
  } else {
    C.foes[0].poison = 6; C.foes[0].hp -= 38; C.block = 12; C.thorns = 3;
    C.foes[0].intent = C.foes[0].moves[0];
    C.hand = [inst('harvest'), inst('canopy'), inst('might'), inst('dart', true), inst('strike')];
    log('The Pale King telegraphs a crushing blow. Block, poison, endure.');
  }
  render();
}
const shot = params.get('shot');
if (shot) stageShot(shot); else render();
