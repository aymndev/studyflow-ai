// Example course list for `npm run import-courses`.
// Copy it to courses.local.js (ignored by git) and describe your own modules there.

const S1 = { year: '2026-2027', semester: 'S1' };
const S2 = { year: '2026-2027', semester: 'S2' };

export const INSTITUTION = { university: 'My university', faculty: 'My faculty', department: 'My department' };

// The semester shown first in the app.
export const CURRENT = S1;

// dir    folder under the import root; everything inside goes to this module (optional)
// skip   subfolders of `dir` to leave out (optional)
// match  how loose files are recognised, tested on lower-case text without accents
// Order matters: put specific subjects before general ones (Web Mining before Web Development).
export const MODULES = [
  { dir: 'Big Data', name: 'Big Data & NoSQL', code: 'BD', professor: null, color: '#0ea5e9', icon: 'database', term: S1,
    match: /big data|nosql|hadoop|mapreduce|mongodb|cassandra/ },
  { dir: 'Machine Learning', name: 'Machine Learning', code: 'ML', professor: null, color: '#6366f1', icon: 'brain', term: S1,
    match: /apprentissage automatique|machine learning|perceptron|k-?means|reseaux? de neurones/ },
  { name: 'Programmation Python', code: 'PY', professor: null, color: '#eab308', icon: 'code', term: S2,
    match: /langage python|python programming|numpy|matplotlib/ },
];

// Photos have no text to read without AI, so list the ones you recognise here. The first matching line wins.
export const PHOTOS = [
  // { test: /^WhatsApp Image 2026-01-15 /, module: 'Programmation Python', title: 'Python exam 2025 (photo)' },
];
