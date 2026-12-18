// A tiny stand-in for the Messages API so AI plumbing (streaming, structured outputs, OCR, grading) is tested offline.
// It does NOT judge answer quality: it returns fixed, schema-valid payloads chosen from the system prompt.
import http from 'node:http';

export const calls = [];

function payloadFor(body) {
  const sys = typeof body.system === 'string' ? body.system : JSON.stringify(body.system || '');
  const userText = JSON.stringify(body.messages?.at(-1)?.content || '');
  if (sys.includes('OCR engine')) return { text: 'Exercice 1 : Calculer la moyenne de 2, 4 et 6.' };
  if (sys.includes('organize university course documents')) {
    return { json: {
      summary: 'Introduction au Big Data.',
      chapters: [{ title: 'Introduction au Big Data', page_start: 1, page_end: 3, summary: 'Les 3V.', lessons: [{ title: 'Définition du Big Data', page_start: 1, page_end: 2, summary: 's' }, { title: 'Les 3V', page_start: 3, page_end: 3, summary: 's' }] }],
      definitions: [
        { term: 'Données', definition: 'valeurs brutes, comme un nombre, un mot ou une mesure, recueillies avant toute interprétation', page: 5 },
        { term: 'Invented term', definition: 'quantum blockchain hyperloop synergy', page: 2 },
      ],
      formulas: [], concepts: [], examples: [], exercises: [],
    } };
  }
  if (sys.includes('interactive lesson')) {
    return { json: {
      title: 'Les 3V', objectives: ['Comprendre les 3V'], key_concepts: ['3V'],
      blocks: [
        { type: 'intro', title: 'Idée', body: 'Le Big Data se caractérise par les 3V.', source_pages: [1, 99], from_course: true, terms: [], steps: [], formula: null, diagram: null, graph: null, check: null },
        { type: 'formula', title: 'Droite', body: 'y = a x + b', source_pages: [1], from_course: false, terms: [], steps: [], diagram: null, graph: null, check: null,
          formula: { latex: 'y = a x + b', expression: 'a * x + b', result_label: 'y', variables: [{ symbol: 'a', latex: 'a', meaning: 'pente', default_value: 2, min: -5, max: 5, step: 0.5 }, { symbol: 'x', latex: 'x', meaning: 'entrée', default_value: 1, min: 0, max: 10, step: 1 }, { symbol: 'b', latex: 'b', meaning: 'ordonnée', default_value: 0, min: -5, max: 5, step: 1 }] } },
        { type: 'check', title: 'Vérifie', body: '', source_pages: [1], from_course: true, terms: [], steps: [], formula: null, diagram: null, graph: null,
          check: { kind: 'mcq', question: 'Combien de V ?', options: ['2', '3', '5'], correct_indices: [1], accepted_answers: [], pairs: [], order: [], tolerance: 0, explanation: 'Volume, Vitesse, Variété.' } },
      ],
    } };
  }
  if (sys.includes('university examiner')) {
    return { json: {
      title: 'Quiz Big Data',
      questions: [
        { type: 'mcq', prompt: 'Combien de V ?', options: ['2', '3', '4', '5'], correct_indices: [1], answer: '3', tolerance: 0, rubric: '', explanation: 'Les 3V.', concept: '3V', difficulty: 'easy', points: 1, source_page: 3, source_id: 'S1' },
        { type: 'numeric', prompt: '1 To = ? Go', options: [], correct_indices: [], answer: '1024', tolerance: 0, rubric: '', explanation: 'Puissances de 2.', concept: 'Unités', difficulty: 'easy', points: 1, source_page: 2, source_id: 'S1' },
        { type: 'short', prompt: 'Définir le Big Data', options: [], correct_indices: [], answer: 'Données volumineuses', tolerance: 0, rubric: 'volume', explanation: 'Déf.', concept: 'Définition Big Data', difficulty: 'medium', points: 2, source_page: 1, source_id: 'S1' },
      ],
    } };
  }
  if (sys.includes('grade university students')) return { json: { grades: [{ question_index: 2, score_fraction: 0.5, feedback: 'Partiel.', mistake_type: 'incomplete' }] } };
  if (sys.includes('study coach')) return { json: { tasks: [{ index: 0, detail: 'Focus: définitions du Big Data.' }] } };
  if (sys.includes('create study flashcards')) return { json: { cards: [{ front: 'Les 3V ?', back: 'Volume, Vitesse, Variété', kind: 'concept', page: 3 }] } };
  if (sys.includes('extract the questions of an official')) return { json: { title: 'Examen 2025', duration_min: 90, questions: [{ type: 'written', prompt: 'Expliquer MapReduce.', options: [], points: 5, page: 1, concept: 'MapReduce' }] } };
  return { text: userText.includes('<sources>') ? 'Le Big Data désigne des données volumineuses [S1].' : 'Bonjour.' };
}

function message(body, text) {
  return {
    id: 'msg_mock', type: 'message', role: 'assistant', model: body.model,
    content: [{ type: 'text', text }], stop_reason: 'end_turn', stop_sequence: null, stop_details: null,
    usage: { input_tokens: 100, output_tokens: 50, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 },
  };
}

export function startMock() {
  const server = http.createServer((req, res) => {
    let raw = '';
    req.on('data', (c) => { raw += c; });
    req.on('end', () => {
      const body = JSON.parse(raw || '{}');
      calls.push({ path: req.url, body });
      if (!req.headers['x-api-key'] && !req.headers.authorization) { res.writeHead(401); return res.end('{}'); }
      const p = payloadFor(body);
      const text = p.json ? JSON.stringify(p.json) : p.text;
      if (!body.stream) {
        res.writeHead(200, { 'content-type': 'application/json' });
        return res.end(JSON.stringify(message(body, text)));
      }
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      const ev = (type, data) => res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`);
      const m = message(body, '');
      ev('message_start', { message: { ...m, content: [], stop_reason: null } });
      ev('content_block_start', { index: 0, content_block: { type: 'text', text: '' } });
      for (let i = 0; i < text.length; i += 40) ev('content_block_delta', { index: 0, delta: { type: 'text_delta', text: text.slice(i, i + 40) } });
      ev('content_block_stop', { index: 0 });
      ev('message_delta', { delta: { stop_reason: 'end_turn', stop_sequence: null }, usage: { output_tokens: 50 } });
      ev('message_stop', {});
      res.end();
    });
  });
  return new Promise((resolve) => server.listen(0, () => resolve({ server, url: `http://127.0.0.1:${server.address().port}` })));
}
