import { shuffle } from '../../engine/random.js';

export interface TriviaSubmission {
  id: string;
  subjectId: string;
  question: string;
  truth: string;
  lies: [string, string];
}

/**
 * Choose and order the questions for one game.
 *
 * Three things at once:
 *   - **Sample randomly**, so a second session with the same group plays
 *     fresh rather than replaying the same questions in the same order.
 *   - **Cap** the count, so a room of twelve doesn't sit through 24 questions.
 *   - **Avoid clustering**, so the room isn't asked three things about Priya
 *     in a row while nobody has asked about Dev yet.
 *
 * The anti-clustering pass is a greedy spread: at each step take the subject
 * with the most questions still to place, excluding whoever was just asked
 * about. That produces a perfect alternation whenever one is possible, and
 * degrades gracefully when one subject dominates the pool.
 */
export function planQuestions(
  submissions: readonly TriviaSubmission[],
  cap: number,
): TriviaSubmission[] {
  if (submissions.length === 0 || cap <= 0) return [];

  // Sample first: shuffle, then take a fair slice per subject so the cap does
  // not silently favour whoever submitted first.
  const bySubject = new Map<string, TriviaSubmission[]>();
  for (const entry of shuffle(submissions)) {
    const list = bySubject.get(entry.subjectId) ?? [];
    list.push(entry);
    bySubject.set(entry.subjectId, list);
  }

  const picked: TriviaSubmission[] = [];
  let round = 0;
  // Round-robin across subjects, so everyone's first question is used before
  // anyone's second.
  while (picked.length < Math.min(cap, submissions.length)) {
    let addedThisRound = false;
    for (const list of bySubject.values()) {
      if (picked.length >= cap) break;
      const entry = list[round];
      if (entry) {
        picked.push(entry);
        addedThisRound = true;
      }
    }
    if (!addedThisRound) break;
    round += 1;
  }

  return spread(picked);
}

/** Greedy re-order so no two adjacent questions share a subject. */
function spread(entries: TriviaSubmission[]): TriviaSubmission[] {
  const pools = new Map<string, TriviaSubmission[]>();
  for (const entry of entries) {
    const list = pools.get(entry.subjectId) ?? [];
    list.push(entry);
    pools.set(entry.subjectId, list);
  }

  const ordered: TriviaSubmission[] = [];
  let previousSubject: string | null = null;

  while (ordered.length < entries.length) {
    // Most-remaining first, skipping whoever we just asked about.
    const candidates = [...pools.entries()]
      .filter(([subject, list]) => list.length > 0 && subject !== previousSubject)
      .sort((a, b) => b[1].length - a[1].length);

    // Only the previous subject has anything left: unavoidable repeat.
    const chosen =
      candidates[0] ??
      [...pools.entries()].find(([, list]) => list.length > 0);
    if (!chosen) break;

    const [subject, list] = chosen;
    ordered.push(list.shift()!);
    previousSubject = subject;
  }

  return ordered;
}

/**
 * Validate one submission.
 *
 * Returns null when it is fine, or a reason to show the player. The truth and
 * both lies must be distinct: two identical options would render as duplicate
 * buttons and make the question unanswerable.
 */
export function validateSubmission(input: {
  question: string;
  truth: string;
  lies: [string, string];
}): string | null {
  const question = input.question.trim();
  const truth = input.truth.trim();
  const lies = input.lies.map((l) => l.trim()) as [string, string];

  if (!question) return 'Write a question first.';
  if (!truth) return 'The true answer is missing.';
  if (!lies[0] || !lies[1]) return 'Both lies are needed.';

  const norm = (value: string): string => value.toLocaleLowerCase();
  if (norm(truth) === norm(lies[0]) || norm(truth) === norm(lies[1])) {
    return 'A lie cannot be the same as the truth.';
  }
  if (norm(lies[0]) === norm(lies[1])) {
    return 'The two lies need to be different.';
  }
  return null;
}
