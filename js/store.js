// Supabase client + all data access in one place.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4';
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config.js';

export const sb = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: { persistSession: true, autoRefreshToken: true },
});

export async function getUser() {
  const { data } = await sb.auth.getUser();
  return data.user ?? null;
}

// ---- Auth ----
export const signUp = (email, password) =>
  sb.auth.signUp({ email, password });
export const signIn = (email, password) =>
  sb.auth.signInWithPassword({ email, password });
export const signOut = () => sb.auth.signOut();

// ---- Profile ----
export async function getProfile() {
  const { data, error } = await sb.from('profiles').select('*').single();
  if (error && error.code !== 'PGRST116') throw error;
  return data;
}
export const saveProfile = (patch) =>
  sb.from('profiles').update(patch).eq('id', patch.id);

// ---- Questions ----
export async function fetchTopics() {
  const { data, error } = await sb.from('topics').select('*').order('name');
  if (error) throw error;
  return data;
}

// Total questions in the bank (for the daily-target calculation).
export async function countQuestions() {
  const { count } = await sb.from('questions').select('*', { count: 'exact', head: true });
  return count ?? 0;
}

// How many questions the user has answered since the given ISO instant (e.g. local midnight).
export async function attemptsSince(userId, iso) {
  const { count } = await sb
    .from('attempts')
    .select('*', { count: 'exact', head: true })
    .eq('user_id', userId)
    .gte('answered_at', iso);
  return count ?? 0;
}

// Build a practice set. If topicId given, filter to it.
export async function fetchQuestions({ topicId = null, limit = 10 } = {}) {
  let q = sb.from('questions').select('id,topic_id,question,options,answer,explanation,difficulty,year,source,lang');
  if (topicId) q = q.eq('topic_id', topicId);
  const { data, error } = await q.limit(200);
  if (error) throw error;
  // shuffle client-side, then slice
  for (let i = data.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [data[i], data[j]] = [data[j], data[i]];
  }
  return data.slice(0, limit);
}

// Questions that are DUE for spaced-repetition review for this user.
export async function fetchDueReview(userId, limit = 15) {
  const { data: rs, error } = await sb
    .from('review_state')
    .select('question_id, due_at')
    .eq('user_id', userId)
    .lte('due_at', new Date().toISOString())
    .order('due_at')
    .limit(limit);
  if (error) throw error;
  if (!rs.length) return [];
  const ids = rs.map((r) => r.question_id);
  const { data: qs, error: e2 } = await sb.from('questions').select('*').in('id', ids);
  if (e2) throw e2;
  return qs;
}

// ---- Attempts + spaced repetition ----
export async function recordAttempt(userId, question, correct, msTaken) {
  await sb.from('attempts').insert({
    user_id: userId, question_id: question.id, correct, ms_taken: msTaken,
  });
  await updateReview(userId, question.id, correct);
}

// SM-2 lite scheduling.
async function updateReview(userId, questionId, correct) {
  const { data } = await sb
    .from('review_state')
    .select('*')
    .eq('user_id', userId)
    .eq('question_id', questionId)
    .maybeSingle();

  let ease = data?.ease ?? 2.5;
  let reps = data?.reps ?? 0;
  let interval = data?.interval_days ?? 0;

  if (correct) {
    reps += 1;
    interval = reps === 1 ? 1 : reps === 2 ? 3 : Math.round(interval * ease);
    ease = Math.min(3.0, ease + 0.08);
  } else {
    reps = 0;
    interval = 0.02; // ~30 min, revisit soon
    ease = Math.max(1.3, ease - 0.25);
  }
  const due = new Date(Date.now() + interval * 24 * 3600 * 1000).toISOString();

  await sb.from('review_state').upsert({
    user_id: userId, question_id: questionId,
    ease, interval_days: interval, reps, due_at: due,
    updated_at: new Date().toISOString(),
  });
}

// ---- Prediction ----
export async function myTopicRanking() {
  const { data, error } = await sb.rpc('my_topic_ranking');
  if (error) throw error;
  return data;
}

// ---- Stats ----
export async function myStats(userId) {
  const { data, error } = await sb
    .from('attempts')
    .select('correct')
    .eq('user_id', userId);
  if (error) throw error;
  const total = data.length;
  const correct = data.filter((a) => a.correct).length;
  const { count: due } = await sb
    .from('review_state')
    .select('*', { count: 'exact', head: true })
    .eq('user_id', userId)
    .lte('due_at', new Date().toISOString());
  return { total, correct, accuracy: total ? correct / total : 0, due: due ?? 0 };
}
