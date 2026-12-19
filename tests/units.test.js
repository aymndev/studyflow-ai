import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'studyflow-unit-'));
const { schedule } = await import('../server/services/srs.js');
const { buildFtsQuery, parsePageRef } = await import('../server/services/retrieval.js');
const { verifyOnPage, ruleBasedStructure } = await import('../server/services/structure.js');
const { gradeObjective } = await import('../server/routes/quiz.js');
const { streak } = await import('../server/routes/study.js');
const { buildPlan } = await import('../server/routes/revision.js');
const { guessKind } = await import('../server/routes/documents.js');

test('SM-2 scheduling', () => {
  const c0 = { ease: 2.5, interval_days: 0, reps: 0, lapses: 0 };
  const a = schedule(c0, 2);
  assert.equal(a.interval_days, 1);
  const b = schedule({ ...c0, ...a }, 2);
  assert.equal(b.interval_days, 6);
  const c = schedule({ ...c0, ...b }, 2);
  assert.ok(c.interval_days > 14 && c.interval_days < 16);
  const lapse = schedule({ ...c0, ...c }, 0);
  assert.equal(lapse.reps, 0);
  assert.ok(lapse.interval_days < 0.01);
  assert.ok(lapse.ease < c.ease);
});

test('FTS query building is safe and accent/stopword aware', () => {
  assert.equal(buildFtsQuery('le la de'), null);
  assert.equal(buildFtsQuery('joi'), '"joi"');
  assert.equal(buildFtsQuery('tri joi', { typing: true }), '"tri" OR "joi"*');
  const q = buildFtsQuery('Qu\'est-ce que le "prétraitement" ? OR DROP');
  assert.ok(q.includes('"pretraitement"*'));
  assert.ok(!q.includes('""'));
  assert.equal(parsePageRef('explique la page 12 stp'), 12);
  assert.equal(parsePageRef('voir p. 7'), 7);
  assert.equal(parsePageRef('rien'), null);
});

test('page verification fixes off-by-one and rejects invented items', () => {
  const pages = ['Introduction générale', 'La régression linéaire modélise une relation entre variables', 'Exercice'];
  assert.deepEqual(verifyOnPage('régression linéaire relation variables', 1, pages).page, 2);
  assert.equal(verifyOnPage('blockchain quantique hyperloop', 2, pages).ok, false);
});

test('rule-based structure detects chapters and lessons from slide headers', () => {
  const pages = [
    'Module X\nPr. Y', 'Chapitre 1 : Introduction\n', 'Définitions\nDéfinition : Une donnée est un fait brut observé et enregistré.\n\nSuite',
    'Définitions\nsuite', 'Méthodes\ncontenu', 'Méthodes\ncontenu 2', 'Chapitre 2 : Avancé', 'Algorithmes\nx', 'Algorithmes\ny',
  ];
  const s = ruleBasedStructure(pages, 'Doc');
  assert.equal(s.chapters.length, 2);
  assert.match(s.chapters[1].title, /Chapitre 2/);
  assert.equal(s.chapters[1].page_start, 7);
  assert.ok(s.items.some((i) => i.kind === 'definition' && i.page_no === 3));
});

test('objective grading: mcq sets, numeric tolerance and comma decimals', () => {
  assert.equal(gradeObjective({ type: 'mcq', correct_indices: [1, 2] }, [2, 1]).fraction, 1);
  assert.equal(gradeObjective({ type: 'mcq', correct_indices: [1, 2] }, [1]).fraction, 0);
  assert.equal(gradeObjective({ type: 'numeric', answer: '3.14', tolerance: 0.01 }, '3,145').fraction, 1);
  assert.equal(gradeObjective({ type: 'numeric', answer: '10' }, 'abc').fraction, 0);
  assert.equal(gradeObjective({ type: 'short', answer: 'x' }, 'x'), null);
});

test('streak counts consecutive days, tolerant of today not yet studied', () => {
  assert.equal(streak(['2026-12-17', '2026-12-16', '2026-12-15', '2026-12-13'], '2026-12-17'), 3);
  assert.equal(streak(['2026-12-16', '2026-12-15'], '2026-12-17'), 2);
  assert.equal(streak(['2026-12-14'], '2026-12-17'), 0);
});

test('revision plan fits days, keeps critical work, puts exam simulation on the last day', () => {
  const chapters = [
    { id: 1, module_id: 1, title: 'A', priority: 'critical', reasons: ['marqué difficile'], flags: { difficult: true } },
    { id: 2, module_id: 1, title: 'B', priority: 'high', reasons: [], flags: {} },
    { id: 3, module_id: 1, title: 'C', priority: 'low', reasons: [], flags: {} },
    { id: 4, module_id: 1, title: 'Série 2', priority: 'high', reasons: [], flags: { practice: true } },
  ];
  const tasks = buildPlan({ days: 3, minutesPerDay: 180, chapters, modules: [{ id: 1, name: 'M', hasOfficial: true }], level: 'average' });
  assert.deepEqual([...new Set(tasks.map((t) => t.day))], [1, 2, 3]);
  assert.ok(tasks.find((t) => t.kind === 'exam').day === 3);
  assert.ok(tasks.some((t) => t.chapter_id === 1 && t.day === 1));
  // A chapter marked difficult is studied again on day 2; an exercise series is practised, not "understood".
  assert.ok(tasks.some((t) => t.chapter_id === 1 && t.day === 2 && t.kind === 'learn'));
  const roomy = buildPlan({ days: 3, minutesPerDay: 300, chapters, modules: [{ id: 1, name: 'M' }], level: 'average' });
  assert.equal(roomy.find((t) => t.chapter_id === 4).title, 'S’entraîner : Série 2');
  assert.ok(!roomy.some((t) => t.chapter_id === 4 && t.kind === 'quiz'));
  const two = buildPlan({ days: 2, minutesPerDay: 120, chapters, modules: [{ id: 1, name: 'M' }], level: 'weak' });
  assert.deepEqual([...new Set(two.map((t) => t.day))], [1, 2]);
  assert.ok(two.some((t) => t.kind === 'exam' && t.day === 2));
});

test('document kind detection from file names', () => {
  assert.equal(guessKind('TP3_Hadoop.pdf'), 'tp');
  assert.equal(guessKind('DW_série 2.pdf'), 'td');
  assert.equal(guessKind('Examen blanc Web Mining.pdf'), 'exam');
  assert.equal(guessKind('Cours NLP Chapitre 1.pdf'), 'course');
  assert.equal(guessKind('Memo_Selenium.pdf'), 'notes');
});

test('definitions are found in English courses too', async () => {
  const { findDefinitions } = await import('../server/services/structure.js');
  const one = findDefinitions('Primary keys\nDefinition of the primary key: A primary key is an attribute that identifies each row uniquely.\n');
  assert.deepEqual(one.map((d) => d.term), ['primary key']);
  assert.match(one[0].body, /^A primary key is an attribute/);
  assert.deepEqual(findDefinitions('Definition: Recursion is a technique where a function calls itself on a smaller problem.\n').map((d) => d.term), ['Recursion']);
  // French stays as it was, including words that begin with "de".
  assert.deepEqual(findDefinitions('Définition de la clé primaire : Une clé primaire est un attribut qui identifie chaque ligne de façon unique.\n').map((d) => d.term), ['clé primaire']);
  // The header of a table under the definition is not part of it.
  assert.equal(findDefinitions('Definition of the key: A key is an attribute that identifies each row uniquely.\nid name\n')[0].body, 'A key is an attribute that identifies each row uniquely.');
  assert.equal(findDefinitions('Definition of the join: A join is an operation that combines the rows of two tables using a shared condition.\nSELECT s.name, d.label FROM student s JOIN department d ON s.department_id = d.id;\n')[0].body, 'A join is an operation that combines the rows of two tables using a shared condition.');
  // A slide that only announces definitions gives no card.
  assert.equal(findDefinitions('Definitions\n1\n2\n').length, 0);
});
