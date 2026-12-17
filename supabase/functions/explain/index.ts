// Optional Edge Function: explain
// On-demand AI explanation for a question. The API key stays server-side.
// Deploy:  supabase functions deploy explain
// Secret:  supabase secrets set ANTHROPIC_API_KEY=sk-ant-...
//
// POST { question, options:[...], answer:index, userAnswer:index }
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });

  // Require a valid user (anon key + user JWT forwarded by supabase-js).
  const supabase = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_ANON_KEY')!,
    { global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } } },
  );
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return new Response('Unauthorized', { status: 401, headers: cors });

  const { question, options, answer } = await req.json();
  const correct = options?.[answer];

  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'x-api-key': Deno.env.get('ANTHROPIC_API_KEY')!,
      'anthropic-version': '2023-06-01',
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      model: 'claude-haiku-5-5',
      max_tokens: 300,
      messages: [{
        role: 'user',
        content: `You are a Kerala PSC Sub Inspector exam tutor. In 3-4 short sentences, explain why the answer to this MCQ is correct and give one memory tip.\n\nQ: ${question}\nOptions: ${JSON.stringify(options)}\nCorrect answer: ${correct}`,
      }],
    }),
  });
  const json = await res.json();
  const text = json?.content?.[0]?.text ?? 'Could not generate an explanation.';
  return new Response(JSON.stringify({ text }), {
    headers: { ...cors, 'Content-Type': 'application/json' },
  });
});
