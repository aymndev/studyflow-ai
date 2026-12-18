// Spaced repetition (SM-2 variant) and flashcard creation from extracted knowledge.
import { db } from '../db.js';

/**
 * grade: 0 = again (don't know), 1 = hard, 2 = good (know), 3 = easy.
 * Returns the new scheduling fields.
 */
export function schedule(card, grade, now = new Date()) {
  let { ease, interval_days: interval, reps, lapses } = card;
  if (grade === 0) {
    reps = 0;
    lapses += 1;
    interval = 10 / 1440; // 10 minutes
    ease = Math.max(1.3, ease - 0.2);
  } else {
    const q = [0, 3, 4, 5][grade];
    ease = Math.max(1.3, ease + (0.1 - (5 - q) * (0.08 + (5 - q) * 0.02)));
    if (reps === 0) interval = grade === 3 ? 3 : 1;
    else if (reps === 1) interval = grade === 1 ? 3 : 6;
    else interval = interval * (grade === 1 ? 1.2 : grade === 3 ? ease * 1.3 : ease);
    reps += 1;
  }
  const due = new Date(now.getTime() + interval * 86400000);
  return { ease: Number(ease.toFixed(3)), interval_days: Number(interval.toFixed(4)), reps, lapses, due_at: due.toISOString().replace('T', ' ').slice(0, 19) };
}

export function cardsFromKnowledge(userId, moduleId, documentId) {
  const items = db.prepare(`SELECT * FROM knowledge_items WHERE module_id = ? AND document_id = ? AND kind IN ('definition','formula','concept') AND verified = 1`).all(moduleId, documentId);
  const ins = db.prepare(`INSERT OR IGNORE INTO flashcards(user_id, module_id, document_id, source_item_id, kind, front, back, page_no) VALUES (?,?,?,?,?,?,?,?)`);
  let n = 0;
  db.transaction(() => {
    for (const it of items) {
      let front, back;
      if (it.kind === 'definition') { front = it.title; back = it.content; }
      else if (it.kind === 'formula') {
        const extra = it.extra ? JSON.parse(it.extra) : {};
        front = it.title;
        const vars = (extra.variables || []).map((v) => `- $${v.symbol}$ : ${v.meaning}`).join('\n');
        back = `$$${it.content}$$${vars ? '\n\n' + vars : ''}${extra.explanation ? '\n\n' + extra.explanation : ''}`;
      } else { front = it.title; back = it.content; }
      if (front.length < 2 || back.length < 5) continue;
      n += ins.run(userId, moduleId, documentId, it.id, it.kind, front.slice(0, 300), back.slice(0, 3000), it.page_no).changes;
    }
  })();
  return n;
}
