# Kviss – your own live quiz

A Kahoot-style quiz for a big screen and phones. It has:

- **4 question types:** multiple choice, true/false, **photo reveal** (a 6×6 grid of squares disappears one by one; guess who it is) and **point drop** (players tap on the photo where they think something is).
- **Live scores:** faster answers get more points (500–1000). In the photo reveal, guessing early pays most (100–1000). In point drop, the closer the tap, the more points.
- **Leaderboard** after each question and a **podium** at the end.
- **Admin login** for you, and **QR code + PIN** for players. No app or account needed on the phones.

Scoring happens on the server, so players can't cheat from their phones, and correct answers are never sent to the phones.

## Design

The look comes from the [Hallmark](https://github.com/Nutlope/hallmark) design skill, theme **Carnival** (the cold-snap drop): warm paper, deep ink, mustard and oxblood, Big Shoulders Display capitals over Golos Text, and hard ink shadows. All colours and fonts live as tokens in `css/tokens.css` and at the top of `css/style.css`, so a change there restyles everything.

## Files

| File | What it is |
|---|---|
| `index.html` | Player page on the phone (the QR code points here) |
| `admin.html` | Your login and quiz editor |
| `host.html` | The big screen (opens when you start a game) |
| `css/tokens.css`, `css/base.css` | Design tokens and base rules (from Hallmark) |
| `js/config.js` | **The only file you need to edit:** your Supabase address and key |
| `supabase/schema.sql` | Database setup, run once |
| `supabase/update-8-avatars-streaks.sql` | Update that adds player figures and streaks |
| `supabase/update-7-answer-info.sql` | Update that adds extra facts with the answer |
| `supabase/update-6-category-list.sql` | Update that adds the ordered category list |
| `supabase/update-5-music.sql` | Update that adds music questions |
| `supabase/update-4-map.sql` | Update that adds map questions |
| `supabase/update-3-start-screen.sql` | Update that adds the start screen (welcome text and background photo) |
| `supabase/update-2-categories.sql` | Update for databases set up before categories were added |

## Setup (about 10 minutes)

### 1. Supabase
1. Go to [supabase.com](https://supabase.com) and create a **new project**, e.g. `kviss`. A separate project from JuleWeb is best, so table names never collide.
2. Open **SQL Editor → New query**, paste the whole of `supabase/schema.sql` and press **Run**. You should see "Success".
3. Go to **Authentication → Users → Add user → Create new user**. Enter your e-mail and a password, and tick **Auto Confirm User**. This is your admin login.
4. Go to **Authentication → Sign In / Providers** and turn **off** "Allow new users to sign up". Then only you can log in.
5. Go to **Project Settings → API** (or **API Keys**) and copy the **Project URL** and the **anon / publishable key**.

### 2. Config
Open `js/config.js` and paste in the two values:

```js
export const SUPABASE_URL = 'https://abcdefgh.supabase.co';
export const SUPABASE_ANON_KEY = 'eyJhbGciOi...';
```

The anon key is designed to be public. The database rules are what keep things safe.

### 3. Netlify
1. Put the folder in a new GitHub repo (e.g. `kviss`).
2. In Netlify: **Add new site → Import from GitHub** and pick the repo.
3. Leave the build command **empty** and set the publish directory to `/` (the repo root). Deploy.

You get an address like `https://kviss-xyz.netlify.app`.

## Running a quiz

1. Go to `https://<your-site>/admin.html` and log in.
2. Click **+ Ny quiz**, give it a name, and add questions:
   - **Flervalg** (multiple choice): 2–4 answers. Tick the right one.
   - **Sant / usant** (true/false): tick True or False.
   - **Bildeavsløring** (photo reveal): upload a photo, write up to 4 names and tick the right one. 36 seconds = one square per second.
   - **Pek på bildet** (point drop): upload a photo, then **click on the photo** where the right spot is.
   - **Musikk**: upload a short audio clip (mp3, m4a or wav, up to 15 MB), choose where it starts and give four answers. The big screen plays the clip during the question; an optional artist photo shows with the answer.
   - **Kart** (map): search for a place or click on the map to set the right spot, choose the players' starting view and how strict the points are («I byen», «I regionen», «I Norge», «I verden»). Players get a real map without place names and zoom with two fingers. Maps from OpenFreeMap (free, no key), data © OpenMapTiles and OpenStreetMap contributors, drawn with MapLibre GL.
   - **Mer info ved fasit** (every question, optional): a short text and/or a picture shown with the answer on the big screen, where the picture is or could be; the text also shows on the phones.
   - **Kategorier** (top of the editor, optional): make the categories and put them in order; that order is the play order. Pick each question's category from its dropdown. Each category opens with its own screen on the big screen; questions without a category come last.
   - **Startskjerm** (top of the editor): an optional welcome line and background photo, shown when you press «Start quiz».
   - Everything saves automatically ("Lagret ✓" at the top).
3. Click **▶ Start spill** on the laptop connected to the TV or projector. Press ⛶ for full screen.
4. Players scan the QR code (or go to the site and enter the PIN) and type a name.
5. Click **Start quiz**. Then use **Space / Enter / →** or the button at the bottom right to move on:
   question → answer → leaderboard → next question … → last answer → winners. The winners screen shows the podium and everyone else in a list, and each phone shows the full result list.

Tips:
- A question ends on its own when everyone has answered or the time runs out.
- In the lobby, click a name to remove a player (e.g. a joke name).
- If the browser refreshes, both the big screen and the phones pick up where they left off.
- Photos are shrunk automatically when uploaded (max 1600 px).

## Skjermvisning

Ekstra skjermer (andre kontorer, grupper med én telefon til å svare og én til å se) åpner
`host.html?pin=123456`, eller velger «Bare se skjermen» på påmeldingssiden. De følger spillet uten
innlogging og uten knapper; bare storskjermen til den som er logget inn styrer. Databasefunksjonen
`screen_state` sender bare det skjermen får vise akkurat nå (se `supabase/update-11-screen-view.sql`).

## Bakgrunnsmusikk

`music/` har tre egne, rettighetsfrie løkker laget for Kviss (Nedtelling, Kjelleren, Tikk-takk).
De kan velges per quiz, eller man kan laste opp sin egen sang. Musikken spilles bare mens folk svarer.
