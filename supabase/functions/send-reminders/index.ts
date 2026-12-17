// Supabase Edge Function: send-reminders
// Invoked by pg_cron (see supabase/cron.sql). Sends a Web Push to every
// subscription whose user has a reminder time matching "now" in their timezone.
//
// Deploy:  supabase functions deploy send-reminders --no-verify-jwt
// Secrets: supabase secrets set VAPID_PUBLIC_KEY=... VAPID_PRIVATE_KEY=... VAPID_SUBJECT=mailto:you@example.com
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4';
import webpush from 'https://esm.sh/web-push@3.6.7';

const supabase = createClient(
  Deno.env.get('SUPABASE_URL')!,
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
);

webpush.setVapidDetails(
  Deno.env.get('VAPID_SUBJECT') ?? 'mailto:admin@example.com',
  Deno.env.get('VAPID_PUBLIC_KEY')!,
  Deno.env.get('VAPID_PRIVATE_KEY')!,
);

function nowHHMM(tz: string): string {
  return new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit', minute: '2-digit', hour12: false, timeZone: tz,
  }).format(new Date());
}

Deno.serve(async () => {
  // profiles whose reminder time matches the current minute in their tz
  const { data: profiles } = await supabase
    .from('profiles')
    .select('id, timezone, reminder_times');

  const dueUsers: string[] = [];
  for (const p of profiles ?? []) {
    const tz = p.timezone || 'Asia/Kolkata';
    const hhmm = nowHHMM(tz);
    if ((p.reminder_times ?? []).includes(hhmm)) dueUsers.push(p.id);
  }
  if (!dueUsers.length) return new Response(JSON.stringify({ sent: 0 }), { status: 200 });

  const { data: subs } = await supabase
    .from('push_subscriptions')
    .select('*')
    .in('user_id', dueUsers);

  let sent = 0;
  for (const s of subs ?? []) {
    try {
      await webpush.sendNotification(
        { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
        JSON.stringify({ title: 'PSC Revision ⏰', body: 'Your due review set is ready. Keep the streak!' }),
      );
      sent++;
    } catch (err) {
      // 404/410 => subscription gone, clean it up
      // deno-lint-ignore no-explicit-any
      const code = (err as any)?.statusCode;
      if (code === 404 || code === 410) {
        await supabase.from('push_subscriptions').delete().eq('endpoint', s.endpoint);
      }
    }
  }
  return new Response(JSON.stringify({ sent }), { status: 200 });
});
