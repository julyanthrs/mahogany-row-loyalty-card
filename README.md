# Mahogany Row loyalty card

A digital stamp card, court bookings and players' group for Mahogany Row, a pickleball court.

| Problem | What solves it |
|---|---|
| Customers have no reason to return | Scan a QR code, get a card. 5 stamps: free paddle rental. 10 stamps: free court hour. |
| One player backs out and the whole game is cancelled | "Someone backed out" keeps the court and asks the regulars to fill the spot. |
| Weekday mornings sit empty | Reports find the quiet hours, and a tap posts a double-stamp offer for them. |

## Try the demo

    npm run demo

It uses made-up customers in a throwaway database held in memory, never your Supabase project, and starts
fresh every time. The links are printed
when it starts. The demo log-ins are at the top of `scripts/demo.js`.

## Set up the real one

The data lives in a [Supabase](https://supabase.com) Postgres database.

1. `npm install`
2. Copy `.env.example` to `.env` and put your database password after `PGPASSWORD=`. For a different
   project, change the other values too (they're under **Connect** in the Supabase dashboard; use the
   **Session pooler** ones). Never commit `.env`.
3. Create the tables, once, and again whenever a new file appears in `supabase/migrations`:

       npx supabase login
       npx supabase link --project-ref mrltwatjgpeskjospcwu
       npx supabase db push

4. `npm run check` confirms the connection and that the public key can't read customers.

**SQLite data from the earlier version is not copied over.** The new database starts empty.

## Start it

    npm start

1. Open http://localhost:3000/setup and enter the setup code printed in the window.
2. Choose the business name, an owner password and a 6-digit PIN for staff to share.
3. In **Settings**, set your rewards, courts, hours and web address.
4. In **Settings > Team**, give each person their own PIN.
5. Print the counter poster from **Settings > Players**.

| Page | Who it's for |
|---|---|
| `/` | Customers: make a card, or log in with mobile number and password |
| `/card` | A customer's card, bookings and group |
| `/staff` | A staff PIN: Counter, Bookings and their own settings. Owner password: those plus Group, Reports and every setting |

### What's on the staff side

- **Counter:** scan or find a player, add stamps, hand over rewards, and make a card for someone joining at the counter. **On court**
  shows who booked each court this hour, or the next: tick players off as they arrive, book an open court, or tap a walk-in to move or cancel.
- **Bookings:** book for a player or a walk-in (up to 6 hours), move or cancel a game, and close courts for repairs or events.
- **Group:** post offers and announcements, and take down posts.
- **Reports:** how full the courts are, top players, regulars who stopped coming, and a player list to download.
- **Settings (staff):** change their own PIN, name the device, see where they're logged in and log a device out.
- **Settings (owner):**
  - *Card, Courts, Players:* the card and rewards, hours, online booking, the notice on every card, the group, the poster.
  - *Team:* a PIN for each person, and four things you can stop staff from doing (move or cancel games, close courts, change a
    player's details, help with forgotten passwords).
  - *Security:* the owner password, the shared PIN (and turning it off), auto-lock, every logged-in device, and a backup.
  - *Activity:* who did what at the counter, for 90 days.

## Before customers can use it

Phones can't reach `localhost`. The app needs to run on an always-on host with a **https** address. The camera
scanner, "Add to phone" and notifications only work over https. Any host that runs Node.js 22.13 or newer will
do. It needs no permanent disk, because nothing is stored on the host. It must be **one** always-running copy of
the app (not serverless functions): live card updates, log-in limits and settings are kept in its memory. If you
change the `settings` table by hand in Supabase, restart the app.

| Setting | Meaning |
|---|---|
| `PORT` | Port to listen on (default 3000) |
| `PGHOST`, `PGPORT`, `PGUSER`, `PGDATABASE` | Where the database is (Supabase session pooler) |
| `PGPASSWORD` | The database password. Secret |
| `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` | Only used by `npm run check`. Not secret |
| `TRUST_PROXY=1` | Set this when the host handles https in front of the app (most do), and only then |
| `PUSH_CONTACT` | `mailto:` address that notification services can contact. Set your own |

On a host, set these in its settings page instead of using a `.env` file.

**Back up** from **Settings > Security**. It's safe while the app is running, and it's one JSON file with every
row. It holds customer details, password hashes and keys, so keep it private.

**To restore**, into a new, empty database only (it refuses if there's data already):

1. Create a new Supabase project, point `.env` at it, and run the three commands in step 3 of the setup
   (with the new project's ref).
2. Stop the app, then run `npm run restore -- path/to/mahogany-backup-YYYY-MM-DD.json`.
3. `npm start` again.

Supabase's free plan pauses a project that hasn't been used for about a week. Open the dashboard to wake it.

## Good to know

- **Apple/Google Wallet:** the card is saved to the phone's home screen, not to Wallet. Wallet passes need
  an Apple Developer account and a Google Wallet issuer account.
- **Customer accounts:** one mobile number, one account. There's no text-message check, so the app can't prove a number
  belongs to the person typing it. If someone used a customer's number, the owner can delete that card from the counter.
- **Players:** customers dress their clay player from Profile. The choices are listed in `public/js/looks.js`, the pictures are
  in `public/art/me`, and `art/scene.js` is what they're made from. Colors from the wheel use the grey
  pictures in `public/art/me/tint`. To add a piece, model it in `art/scene.js`, then run `node shoot.cjs wear:name 96 lime+cream+wood+sage+clay+blush+sky+butter+dark out`
  and `node shoot.cjs tint:name 96 1 out/tint`.
- **Deleting an account** cancels that customer's upcoming games and tells anyone who joined them.
- **Forgotten passwords:** open the customer's card at the counter, check it's them, and choose **Forgot password**.
  They scan the code and pick a new one. It works once, for 15 minutes.
- **Staff PINs** are all different, because the PIN is how the app knows who is logging in. If someone forgets theirs, the owner sets
  a new one in **Settings > Team**. A forgotten owner password can't be reset from the app, so keep it somewhere safe.
- **iPhone notifications** only work after the customer adds the card to their Home Screen.
- **Messenger:** Facebook doesn't let apps run group chats, so the group is built in. You can add a link to
  your own Messenger group in Settings.
- **Payments** aren't taken here. Customers pay at the counter.
- **Personal data:** the app stores names, mobile numbers and visits. The owner can delete a customer from the counter page.

## Tests

    npm test

They run on an in-process Postgres (PGlite) with the same migration files, and never connect to Supabase.
It has a single connection, so it can't show two database connections racing each other.

## The clay pictures

The pictures in `public/art` are 3D renders. Their models are in `art/scene.js`. To change one, run `npm install --no-save three playwright-core` in the `art` folder, then `node shoot.cjs ball,trophy 112 1 out`, and convert the PNGs to WebP. This needs Microsoft Edge.
