// Web Push + local reminder helpers.
import { sb } from './store.js';
import { VAPID_PUBLIC_KEY, BASE_PATH } from './config.js';

export async function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return null;
  try {
    return await navigator.serviceWorker.register(BASE_PATH + 'sw.js', { scope: BASE_PATH });
  } catch (e) {
    console.warn('SW registration failed', e);
    return null;
  }
}

function urlB64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(base64);
  return Uint8Array.from([...raw].map((c) => c.charCodeAt(0)));
}

// Ask permission and subscribe this device to Web Push (server-sent reminders).
export async function enablePush(userId) {
  if (!VAPID_PUBLIC_KEY) {
    return { ok: false, reason: 'Push not configured (no VAPID key).' };
  }
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') return { ok: false, reason: 'Permission denied.' };

  const reg = await navigator.serviceWorker.ready;
  const sub = await reg.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: urlB64ToUint8Array(VAPID_PUBLIC_KEY),
  });
  const json = sub.toJSON();
  await sb.from('push_subscriptions').upsert({
    user_id: userId,
    endpoint: json.endpoint,
    p256dh: json.keys.p256dh,
    auth: json.keys.auth,
  }, { onConflict: 'endpoint' });
  return { ok: true };
}

// Lightweight in-session reminder: schedules a local notification while the app
// (or its installed window) is open. Server-side pg_cron handles reminders when closed.
export function scheduleLocalReminder(times, body) {
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  const text = body || 'Your spaced-repetition set is ready. Keep the streak!';
  const now = new Date();
  times.forEach((hhmm) => {
    const [h, m] = hhmm.split(':').map(Number);
    const t = new Date(now);
    t.setHours(h, m, 0, 0);
    if (t <= now) t.setDate(t.getDate() + 1);
    const delay = t - now;
    if (delay > 2 ** 31 - 1) return; // setTimeout cap
    setTimeout(() => {
      navigator.serviceWorker.ready.then((reg) =>
        reg.showNotification('PSC Revision Time ⏰', {
          body: text,
          icon: BASE_PATH + 'icons/icon-192.png',
          badge: BASE_PATH + 'icons/icon-192.png',
          tag: 'psc-revision',
        })
      );
    }, delay);
  });
}
