require('dotenv').config();
const express = require('express');
const session = require('express-session');
const axios = require('axios');
const path = require('path');
const crypto = require('crypto');

const app = express();
const PORT = process.env.PORT || 3000;

const HEVY_AUTH_URL = 'https://hevy.com/oauth/authorize';
const HEVY_TOKEN_URL = 'https://api.hevyapp.com/oauth/token';
const HEVY_API_BASE = 'https://api.hevyapp.com/v1';

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, 'public')));

app.use(session({
  secret: process.env.SESSION_SECRET || 'bossfight-secret',
  resave: false,
  saveUninitialized: false,
  proxy: true,
  cookie: { 
    secure: true,
    sameSite: 'none',
    httpOnly: true,
    maxAge: 24 * 60 * 60 * 1000
  }
}));

const bosses = new Map();
const userSessions = new Map();
const userFights = new Map();
const userVolume = new Map(); // userId -> used volume

const BOSS_NAMES = [
  'Iron Titan', 'Volume Demon', 'Plate Crusher', 'Rep Reaper',
  'Squat Lord', 'Bench Beast', 'Deadlift Dragon', 'Hypertrophy Hydra'
];

function createBoss(level = 1) {
  const baseHp = 25000;
  return {
    name: BOSS_NAMES[Math.floor(Math.random() * BOSS_NAMES.length)],
    level,
    maxHp: Math.round(baseHp * Math.pow(1.25, level - 1)),
    currentHp: 0
  };
}

app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.get('/auth', (req, res) => {
  const params = new URLSearchParams({
    client_id: process.env.HEVY_CLIENT_ID,
    redirect_uri: process.env.REDIRECT_URI,
    response_type: 'code',
    scope: 'workouts:read profile:read',
    state: Math.random().toString(36).substring(7)
  });
  res.redirect(`${HEVY_AUTH_URL}?${params.toString()}`);
});

app.get('/callback', async (req, res) => {
  const { code, error } = req.query;
  if (error || !code) return res.redirect('/?error=auth_failed');

  try {
    const tokenRes = await axios.post(HEVY_TOKEN_URL, {
      grant_type: 'authorization_code',
      code,
      redirect_uri: process.env.REDIRECT_URI,
      client_id: process.env.HEVY_CLIENT_ID,
      client_secret: process.env.HEVY_CLIENT_SECRET
    });

    req.session.accessToken = tokenRes.data.access_token;
    console.log('Token received, fetching user...');

    const userRes = await axios.get(`${HEVY_API_BASE}/user/info`, {
      headers: { Authorization: `Bearer ${req.session.accessToken}` }
    });
    const user = userRes.data.data || userRes.data;
    req.session.userId = user.id;
    req.session.userName = user.name || user.username || 'Unknown';
    console.log('User logged in:', req.session.userName);

    userSessions.set(user.id, {
      accessToken: req.session.accessToken,
      name: req.session.userName
    });

    res.redirect('/');
  } catch (err) {
    console.error('Auth error:', err.response?.data || err.message);
    console.error('Full error:', err.response?.status, err.response?.statusText);
    res.redirect('/?error=token_failed');
  }
});

app.get('/api/me', (req, res) => {
  if (!req.session.accessToken) return res.status(401).json({ loggedIn: false });

  const fights = userFights.get(req.session.userId) || new Set();
  res.json({
    loggedIn: true,
    name: req.session.userName,
    activeFights: Array.from(fights)
  });
});

app.post('/api/logout', (req, res) => {
  const userId = req.session.userId;
  if (userId) {
    userFights.delete(userId);
    userSessions.delete(userId);
    userVolume.delete(userId);
  }
  req.session.destroy(() => res.json({ success: true }));
});

app.post('/api/boss', (req, res) => {
  if (!req.session.userId) return res.status(401).json({ error: 'Not authenticated' });

  const { mode = 'solo' } = req.body;

  if (mode === 'solo') {
    const existing = userFights.get(req.session.userId) || new Set();
    for (const key of existing) {
      const f = bosses.get(key);
      if (f && f.mode === 'solo') {
        return res.status(400).json({ error: 'You already have an active solo fight' });
      }
    }
  }

  const code = mode === 'multi' ? crypto.randomBytes(3).toString('hex').toUpperCase() : null;
  const boss = createBoss(1);
  boss.currentHp = boss.maxHp;

  const fight = {
    code,
    mode,
    creatorId: req.session.userId,
    boss,
    participants: new Map(),
    createdAt: Date.now()
  };

  fight.participants.set(req.session.userId, {
    name: req.session.userName,
    damage: 0
  });

  const key = code || ('solo-' + req.session.userId + '-' + Date.now());
  bosses.set(key, fight);

  if (!userFights.has(req.session.userId)) userFights.set(req.session.userId, new Set());
  userFights.get(req.session.userId).add(key);

  res.json({ code, mode, boss, key });
});

app.post('/api/boss/:code/join', (req, res) => {
  if (!req.session.userId) return res.status(401).json({ error: 'Not authenticated' });

  const fight = bosses.get(req.params.code.toUpperCase());
  if (!fight) return res.status(404).json({ error: 'Fight not found' });

  if (!fight.participants.has(req.session.userId)) {
    fight.participants.set(req.session.userId, {
      name: req.session.userName,
      damage: 0
    });
  }

  if (!userFights.has(req.session.userId)) userFights.set(req.session.userId, new Set());
  userFights.get(req.session.userId).add(fight.code);

  res.json({ success: true });
});

app.post('/api/boss/:code/end', (req, res) => {
  const userId = req.session.userId;
  if (!userId) return res.status(401).json({ error: 'Not authenticated' });

  const key = req.params.code;
  const fight = bosses.get(key);
  if (!fight) return res.status(404).json({ error: 'Fight not found' });

  if (fight.mode === 'multi' && fight.creatorId !== userId) {
    return res.status(403).json({ error: 'Only the creator can end a multi fight' });
  }

  bosses.delete(key);
  // Remove from all participants
  for (const [pid] of fight.participants) {
    if (userFights.has(pid)) userFights.get(pid).delete(key);
  }

  res.json({ success: true });
});

app.get('/api/boss/:code', (req, res) => {
  const fight = bosses.get(req.params.code);
  if (!fight) return res.status(404).json({ error: 'Fight not found' });

  const leaderboard = Array.from(fight.participants.values())
    .sort((a, b) => b.damage - a.damage);

  res.json({
    code: fight.code,
    mode: fight.mode,
    boss: fight.boss,
    totalDamage: Array.from(fight.participants.values()).reduce((sum, p) => sum + p.damage, 0),
    leaderboard
  });
});

app.get('/api/volume', async (req, res) => {
  if (!req.session.userId) return res.status(401).json({ error: 'Not authenticated' });

  const session = userSessions.get(req.session.userId);
  if (!session) return res.json({ volume: 0 });

  try {
    const workoutsRes = await axios.get(`${HEVY_API_BASE}/workouts?page=1&pageSize=10`, {
      headers: { Authorization: `Bearer ${session.accessToken}` }
    });

    let volume = 0;
    const workouts = workoutsRes.data.workouts || workoutsRes.data || [];
    const monthStart = new Date();
    monthStart.setDate(1);
    monthStart.setHours(0, 0, 0, 0);

    for (const w of workouts) {
      const start = new Date(w.start_time || w.startTime).getTime();
      if (start < monthStart.getTime()) continue;
      for (const ex of w.exercises || []) {
        for (const set of ex.sets || []) {
          volume += (set.weight_kg || 0) * (set.reps || 0);
        }
      }
    }

    const available = Math.max(0, Math.round(volume) - (userVolume.get(req.session.userId) || 0));
    res.json({ volume: available, total: Math.round(volume) });
  } catch (e) {
    res.json({ volume: 0, total: 0 });
  }
});

const userHighestLevel = new Map(); // userId -> highest level this month

app.post('/api/boss/:code/assign', async (req, res) => {
  if (!req.session.userId) return res.status(401).json({ error: 'Not authenticated' });

  const fight = bosses.get(req.params.code);
  if (!fight) return res.status(404).json({ error: 'Fight not found' });

  const { amount } = req.body;
  const toAssign = Number(amount) || 0;
  if (toAssign <= 0) return res.status(400).json({ error: 'Invalid amount' });

  const used = userVolume.get(req.session.userId) || 0;
  const session = userSessions.get(req.session.userId);

  // Calculate current available volume
  let totalVolume = 0;
  if (session) {
    try {
      const workoutsRes = await axios.get(`${HEVY_API_BASE}/workouts?page=1&pageSize=10`, {
        headers: { Authorization: `Bearer ${session.accessToken}` }
      });
      const workouts = workoutsRes.data.workouts || workoutsRes.data || [];
      const weekAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
      for (const w of workouts) {
        const start = new Date(w.start_time || w.startTime).getTime();
        if (start < weekAgo) continue;
        for (const ex of w.exercises || []) {
          for (const set of ex.sets || []) {
            totalVolume += (set.weight_kg || 0) * (set.reps || 0);
          }
        }
      }
    } catch (e) {}
  }

  const available = Math.max(0, Math.round(totalVolume) - used);
  if (toAssign > available) {
    return res.status(400).json({ error: 'Not enough volume available', available });
  }

  userVolume.set(req.session.userId, used + toAssign);

  const participant = fight.participants.get(req.session.userId);
  if (participant) participant.damage += toAssign;

  let leveledUp = false;
  let remaining = toAssign;
  while (remaining > 0) {
    const damageThisBoss = Math.min(remaining, fight.boss.currentHp);
    fight.boss.currentHp -= damageThisBoss;
    remaining -= damageThisBoss;

    if (fight.boss.currentHp <= 0 && remaining > 0) {
      fight.boss = createBoss(fight.boss.level + 1);
      fight.boss.currentHp = fight.boss.maxHp;
      leveledUp = true;
      const currentHigh = userHighestLevel.get(req.session.userId) || 1;
      if (fight.boss.level > currentHigh) userHighestLevel.set(req.session.userId, fight.boss.level);
    }
  }

  res.json({ success: true, remaining, boss: fight.boss, leveledUp });
});

app.get('/api/achievements', (req, res) => {
  if (!req.session.userId) return res.status(401).json({ error: 'Not authenticated' });
  const level = userHighestLevel.get(req.session.userId) || 1;
  res.json({ highestLevel: level });
});

app.listen(PORT, () => {
  console.log(`Boss Fight running on http://localhost:${PORT}`);
});
