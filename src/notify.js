import { sendNotification } from 'web-push';
import { Oops } from './errors.js';

// Only real browser push services, so a made-up address can't turn this server into a request relay.
const PUSH_HOSTS = [/^fcm\.googleapis\.com$/, /\.push\.services\.mozilla\.com$/, /\.push\.apple\.com$/, /\.notify\.windows\.com$/];

export function createNotifier(db, { contact }) {
  const keys = db.getKey('vapid'); // made by openDb
  const open = new Map(); // member id -> live connections

  return {
    publicKey: keys.publicKey,

    listen(memberId, req, res) {
      res.set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', 'X-Accel-Buffering': 'no' });
      res.flushHeaders();
      res.write('retry: 3000\n\n');
      if (!open.has(memberId)) open.set(memberId, new Set());
      const set = open.get(memberId).add(res);
      const beat = setInterval(() => res.write(':\n\n'), 25000);
      req.on('close', () => {
        clearInterval(beat);
        set.delete(res);
        if (!set.size && open.get(memberId) === set) open.delete(memberId);
      });
    },

    // Updates an open card straight away.
    live(memberIds, event) {
      for (const id of memberIds ?? open.keys()) {
        for (const res of open.get(id) || []) res.write(`data: ${JSON.stringify(event)}\n\n`);
      }
    },

    // Ends a member's live connections. Their phones reconnect, and signed-out ones land on the log-in page.
    hangUp(memberId) {
      const set = open.get(memberId);
      open.delete(memberId); // first, so nothing is written to a connection that is closing
      for (const res of set || []) res.end();
    },

    async subscribe(memberId, sub) {
      let host = '';
      try {
        const u = new URL(sub.endpoint);
        if (u.protocol === 'https:' && !u.port) host = u.hostname;
      } catch { /* falls through to the check below */ }
      const ok = PUSH_HOSTS.some((r) => r.test(host)) && typeof sub.keys?.p256dh === 'string' && typeof sub.keys?.auth === 'string';
      if (!ok) throw new Oops(400, 'This browser’s notifications aren’t supported.');
      const clean = { endpoint: sub.endpoint, keys: { p256dh: sub.keys.p256dh, auth: sub.keys.auth } };
      await db.run('INSERT INTO push_subs (endpoint, member_id, sub) VALUES (?,?,?) ON CONFLICT(endpoint) DO UPDATE SET member_id = excluded.member_id, sub = excluded.sub',
        clean.endpoint, memberId, JSON.stringify(clean));
    },

    // Lock-screen notification. Never blocks or fails the request that caused it.
    push(memberIds, msg) {
      const vapidDetails = { subject: contact, publicKey: keys.publicKey, privateKey: keys.privateKey };
      // shortcut: a notification still being looked up when the app stops is lost.
      db.all('SELECT * FROM push_subs WHERE member_id = ANY(?)', memberIds).then((rows) => {
        for (const row of rows) {
          Promise.resolve().then(() => sendNotification(JSON.parse(row.sub), JSON.stringify(msg), { vapidDetails, TTL: 6 * 3600, timeout: 10000 })).catch((e) => {
            if (e.statusCode === 404 || e.statusCode === 410) {
              db.run('DELETE FROM push_subs WHERE endpoint = ?', row.endpoint).catch(() => { /* shutting down */ });
            } else console.error('Notification not delivered:', e.statusCode || e.message);
          });
        }
      }).catch((e) => console.error('Notification not delivered:', e.message));
    },
  };
}
