# Boss Fight

A multiplayer boss battle game powered by your Hevy workouts.

Connect your Hevy account, start a Solo or Multiplayer fight, and use the volume from your workouts to deal damage to virtual bosses. Defeat a boss and a stronger one appears. Play alone or with friends using a join code.

**Live Demo:** [https://boss-fight.onrender.com](https://boss-fight.onrender.com)

---

## How It Works

1. Connect your Hevy account (OAuth).
2. Start a **Solo** fight (only one active at a time) or a **Multiplayer** fight (unlimited, shareable via code).
3. Your workouts from the current calendar month generate volume (weight × reps).
4. Assign that volume to a boss to deal damage.
5. When a boss reaches 0 HP, a new, stronger boss appears. Leftover volume carries over.
6. In Multiplayer, only the creator can end the fight.
7. The page auto-refreshes every 3 seconds so everyone sees damage and level-ups in real time.

### Volume Rules

- Volume is calculated from all workouts in the current month.
- You can only assign volume that is still available (total volume minus already assigned).
- You cannot split volume across fights in one action (except when a boss is defeated and overflow happens automatically).
- There is a “Full Volume” button that assigns everything available to the selected fight.

### Boss Progression

- Bosses start at Level 1 with 25,000 HP.
- Each new level has 25% more HP than the previous one.
- Visual stages change based on remaining HP:
  - 100–80% → Stage 1
  - 80–60% → Stage 2
  - 60–40% → Stage 3
  - 40–20% → Stage 4
  - 20–0% → Stage 5
- Your highest level reached this month is shown as a trophy.

### Multiplayer

- Create a Multiplayer fight and share the 6-character code.
- Friends can join with the code.
- Everyone sees the same boss and leaderboard.
- Only the creator can end the fight.
- When the creator ends it, the fight disappears for everyone (auto-refresh).

---

## Privacy Policy

Boss Fight only uses your Hevy data to calculate workout volume and display your name.

**What we access:**
- Workout history (read-only) to calculate volume
- Profile information (name / username)

**What we store:**
- Your access token (in memory, session only)
- Fight data (boss HP, damage dealt, participants)
- Assigned volume and highest level reached

**What we do not do:**
- We do not store your workouts permanently
- We do not sell or share your data
- We do not create or modify workouts in your Hevy account

All data is stored in memory on the server and is lost when the server restarts. Sessions expire after 24 hours.

By connecting your Hevy account you agree that Boss Fight may read your workout data for the purpose of calculating volume and displaying your progress in the game.

---

## Setup (Local)

1. Clone the repository
2. `npm install`
3. Copy `.env.example` to `.env` and fill in:
   - `HEVY_CLIENT_ID`
   - `HEVY_CLIENT_SECRET`
   - `REDIRECT_URI` (e.g. `http://localhost:3000/callback`)
   - `SESSION_SECRET`
4. `npm run dev`
5. Open `http://localhost:3000`

### Hevy Developer Portal

- Create an app
- Scopes: `workouts:read` and `profile:read`
- Redirect URI must match exactly what you put in `.env`

---

## Deployment (Render)

1. Push to GitHub
2. Create a new Web Service on Render
3. Build Command: `npm install`
4. Start Command: `node server.js`
5. Environment Variables:
   - `HEVY_CLIENT_ID`
   - `HEVY_CLIENT_SECRET`
   - `REDIRECT_URI` = `https://your-app.onrender.com/callback`
   - `SESSION_SECRET`
   - `PORT` = `10000`
6. Update the Redirect URI in the Hevy Developer Portal to match

---

## Tech Stack

- Node.js + Express
- express-session
- Axios (Hevy API)
- Vanilla HTML/CSS/JS frontend
- In-memory storage (fights, volume, sessions)

---

## License

MIT
