// Interface translations (FR / EN / AR): short labels by key here, longer texts by their French sentence in i18n-text.js.
// Missing keys fall back to English, then to the key.
import { TEXT } from './i18n-text.js';

const en = {
  prio_critical: 'Critical', prio_high: 'High', prio_medium: 'Medium', prio_low: 'Low',
  dashboard: 'Dashboard', modules: 'Modules', documents: 'Documents', solver: 'Exercise solver', quizzes: 'Quizzes & exams', flashcards: 'Flashcards',
  rattrapage: 'Rattrapage mode', workspace: 'My workspace', timer: 'Focus timer', stats: 'Statistics', settings: 'Settings', admin: 'Administration',
  study: 'Study', more: 'More', home: 'Home', learn: 'Learn', practice: 'Practice', organize: 'Organize',
  search_placeholder: 'Search your courses, notes…', logout: 'Sign out',
  welcome: 'Welcome back', good_morning: 'Good morning', good_afternoon: 'Good afternoon', good_evening: 'Good evening',
  quick_study: 'Quick study', continue_learning: 'Continue learning', explain_pdf: 'Explain a PDF', solve_exercise: 'Solve an exercise', generate_quiz: 'Generate a quiz', exam_simulation: 'Exam simulation',
  upcoming_exams: 'Upcoming exams', recent_lessons: 'Recently studied', recent_documents: 'Recent documents', weak_points: 'Weak points', recommended: 'Recommended for you',
  daily_goal: 'Daily goal', streak: 'Day streak', study_time: 'Study time', progress: 'Progress', due_cards: 'Cards due', days_left: 'days left', today: 'Today',
  new_module: 'New module', upload: 'Upload', upload_documents: 'Upload documents', create: 'Create', save: 'Save', cancel: 'Cancel', delete: 'Delete', edit: 'Edit', close: 'Close', back: 'Back', next: 'Next', previous: 'Previous', retry: 'Retry', open: 'Open', start: 'Start', submit: 'Submit', loading: 'Loading…',
  outline: 'Course outline', overview: 'Overview', knowledge: 'Key content', definitions: 'Definitions', formulas: 'Formulas', examples: 'Examples', exercises: 'Exercises', concepts: 'Concepts', notes: 'Notes', resources: 'Videos & resources', chat: 'AI assistant', past_exams: 'Past exams',
  lesson: 'Lesson', chapter: 'Chapter', page: 'Page', pages: 'pages', original: 'Original', text: 'Text', explanation: 'Explanation',
  ask_anything: 'Ask anything about this module…', thinking: 'Thinking…', sources: 'Sources', not_in_course: 'Not from your documents',
  level_beginner: 'Beginner', level_intermediate: 'Intermediate', level_advanced: 'Advanced', level_exam: 'Exam-focused',
  explain_lesson: 'Explain this lesson', regenerate: 'Regenerate', listen: 'Listen', stop: 'Stop', save_explanation: 'Save explanation', ask_professor: 'Ask the professor',
  check_answer: 'Check', correct: 'Correct', incorrect: 'Not quite', show_answer: 'Show answer', try_again: 'Try again',
  ai_off: 'AI is not configured on this server. Document reading, search, flashcards and planning still work; AI explanations need ANTHROPIC_API_KEY.',
  explanation_language: 'Explanation language', interface_language: 'Interface language', theme: 'Theme', light: 'Light', dark: 'Dark', system: 'System',
  plan: 'Plan', usage: 'Usage', upgrade: 'Upgrade', profile: 'Profile', password: 'Password', email: 'Email', name: 'Name',
  sign_in: 'Sign in', sign_up: 'Create account', forgot: 'Forgot password?', reset_password: 'Reset password',
  know: 'Know', dont_know: "Don't know", hard: 'Hard', easy: 'Easy', good: 'Good', again: 'Again',
  no_data: 'Nothing here yet', exam_date: 'Exam date', hours_per_day: 'Hours per day', level: 'Current level', difficult_chapters: 'Difficult chapters',
  readiness: 'Readiness', countdown: 'Countdown', day: 'Day', tasks: 'Tasks', generate_plan: 'Generate my plan', no_guarantee: 'This plan helps you prepare; it cannot guarantee an exam result.',
  official: 'Official exam', ai_generated: 'AI-generated practice', score: 'Score', duration: 'Duration', questions: 'Questions', difficulty: 'Difficulty', mixed: 'Mixed',
  study_mode: 'Study mode (answers visible)', test_mode: 'Test mode', time_left: 'Time left', review: 'Review', weak_concepts: 'Concepts to work on', revisit: 'Lessons to revisit',
  focus: 'Focus', break: 'Break', pomodoro: 'Pomodoro', minutes: 'min', sessions: 'Sessions', this_week: 'This week',
  highlights: 'Highlights', bookmarks: 'Bookmarks', saved: 'Saved explanations', favorites: 'Favorite exercises', history: 'Study history', all: 'All',
};

const fr = {
  prio_critical: 'Critique', prio_high: 'Haute', prio_medium: 'Moyenne', prio_low: 'Basse',
  dashboard: 'Tableau de bord', modules: 'Modules', documents: 'Documents', solver: "Solveur d'exercices", quizzes: 'Quiz & examens', flashcards: 'Flashcards',
  rattrapage: 'Mode Rattrapage', workspace: 'Mon espace', timer: 'Minuteur focus', stats: 'Statistiques', settings: 'Paramètres', admin: 'Administration',
  study: 'Étudier', more: 'Plus', home: 'Accueil', learn: 'Apprendre', practice: "S'entraîner", organize: 'Organiser',
  search_placeholder: 'Rechercher dans tes cours, notes…', logout: 'Se déconnecter',
  welcome: 'Bon retour', good_morning: 'Bonjour', good_afternoon: 'Bon après-midi', good_evening: 'Bonsoir',
  quick_study: 'Étude rapide', continue_learning: 'Continuer', explain_pdf: 'Expliquer un PDF', solve_exercise: 'Résoudre un exercice', generate_quiz: 'Générer un quiz', exam_simulation: "Simulation d'examen",
  upcoming_exams: 'Examens à venir', recent_lessons: 'Étudiés récemment', recent_documents: 'Documents récents', weak_points: 'Points faibles', recommended: 'Recommandé pour toi',
  daily_goal: 'Objectif du jour', streak: 'Jours de suite', study_time: "Temps d'étude", progress: 'Progression', due_cards: 'Cartes à réviser', days_left: 'jours restants', today: "Aujourd'hui",
  new_module: 'Nouveau module', upload: 'Importer', upload_documents: 'Importer des documents', create: 'Créer', save: 'Enregistrer', cancel: 'Annuler', delete: 'Supprimer', edit: 'Modifier', close: 'Fermer', back: 'Retour', next: 'Suivant', previous: 'Précédent', retry: 'Réessayer', open: 'Ouvrir', start: 'Commencer', submit: 'Valider', loading: 'Chargement…',
  outline: 'Plan du cours', overview: "Vue d'ensemble", knowledge: 'Contenu clé', definitions: 'Définitions', formulas: 'Formules', examples: 'Exemples', exercises: 'Exercices', concepts: 'Concepts', notes: 'Notes', resources: 'Vidéos & ressources', chat: 'Assistant IA', past_exams: 'Anciens examens',
  lesson: 'Leçon', chapter: 'Chapitre', page: 'Page', pages: 'pages', original: 'Original', text: 'Texte', explanation: 'Explication',
  ask_anything: 'Pose une question sur ce module…', thinking: 'Réflexion…', sources: 'Sources', not_in_course: 'Hors de tes documents',
  level_beginner: 'Débutant', level_intermediate: 'Intermédiaire', level_advanced: 'Avancé', level_exam: 'Spécial examen',
  explain_lesson: 'Expliquer cette leçon', regenerate: 'Régénérer', listen: 'Écouter', stop: 'Arrêter', save_explanation: "Enregistrer l'explication", ask_professor: 'Demander au professeur',
  check_answer: 'Vérifier', correct: 'Correct', incorrect: 'Pas tout à fait', show_answer: 'Voir la réponse', try_again: 'Réessayer',
  ai_off: "L'IA n'est pas configurée sur ce serveur. Lecture, recherche, flashcards et planning fonctionnent ; les explications IA nécessitent ANTHROPIC_API_KEY.",
  explanation_language: "Langue d'explication", interface_language: "Langue de l'interface", theme: 'Thème', light: 'Clair', dark: 'Sombre', system: 'Système',
  plan: 'Abonnement', usage: 'Utilisation', upgrade: 'Passer à la version supérieure', profile: 'Profil', password: 'Mot de passe', email: 'E-mail', name: 'Nom',
  sign_in: 'Se connecter', sign_up: 'Créer un compte', forgot: 'Mot de passe oublié ?', reset_password: 'Réinitialiser le mot de passe',
  know: 'Je sais', dont_know: 'Je ne sais pas', hard: 'Difficile', easy: 'Facile', good: 'Bien', again: 'À revoir',
  no_data: 'Rien pour le moment', exam_date: "Date de l'examen", hours_per_day: 'Heures par jour', level: 'Niveau actuel', difficult_chapters: 'Chapitres difficiles',
  readiness: 'Préparation', countdown: 'Compte à rebours', day: 'Jour', tasks: 'Tâches', generate_plan: 'Générer mon plan', no_guarantee: 'Ce plan t’aide à te préparer ; il ne garantit aucun résultat à l’examen.',
  official: 'Examen officiel', ai_generated: "Entraînement généré par l'IA", score: 'Score', duration: 'Durée', questions: 'Questions', difficulty: 'Difficulté', mixed: 'Mixte',
  study_mode: 'Mode étude (réponses visibles)', test_mode: 'Mode test', time_left: 'Temps restant', review: 'Correction', weak_concepts: 'Concepts à travailler', revisit: 'Leçons à revoir',
  focus: 'Focus', break: 'Pause', pomodoro: 'Pomodoro', minutes: 'min', sessions: 'Sessions', this_week: 'Cette semaine',
  highlights: 'Surlignages', bookmarks: 'Signets', saved: 'Explications enregistrées', favorites: 'Exercices favoris', history: "Historique d'étude", all: 'Tout',
};

const ar = {
  prio_critical: 'حرجة', prio_high: 'عالية', prio_medium: 'متوسطة', prio_low: 'منخفضة',
  dashboard: 'لوحة التحكم', modules: 'المواد', documents: 'المستندات', solver: 'حل التمارين', quizzes: 'الاختبارات والامتحانات', flashcards: 'البطاقات التعليمية',
  rattrapage: 'وضع الاستدراك', workspace: 'مساحتي', timer: 'مؤقت التركيز', stats: 'الإحصائيات', settings: 'الإعدادات', admin: 'الإدارة',
  study: 'ادرس', more: 'المزيد', home: 'الرئيسية', learn: 'تعلّم', practice: 'تدرّب', organize: 'نظّم',
  search_placeholder: 'ابحث في دروسك وملاحظاتك…', logout: 'تسجيل الخروج',
  welcome: 'مرحبًا بعودتك', good_morning: 'صباح الخير', good_afternoon: 'مساء الخير', good_evening: 'مساء الخير',
  quick_study: 'دراسة سريعة', continue_learning: 'تابع التعلم', explain_pdf: 'اشرح ملف PDF', solve_exercise: 'حل تمرين', generate_quiz: 'أنشئ اختبارًا', exam_simulation: 'محاكاة امتحان',
  upcoming_exams: 'الامتحانات القادمة', recent_lessons: 'دروس حديثة', recent_documents: 'مستندات حديثة', weak_points: 'نقاط الضعف', recommended: 'مقترح لك',
  daily_goal: 'الهدف اليومي', streak: 'أيام متتالية', study_time: 'وقت الدراسة', progress: 'التقدم', due_cards: 'بطاقات للمراجعة', days_left: 'أيام متبقية', today: 'اليوم',
  new_module: 'مادة جديدة', upload: 'رفع', upload_documents: 'رفع مستندات', create: 'إنشاء', save: 'حفظ', cancel: 'إلغاء', delete: 'حذف', edit: 'تعديل', close: 'إغلاق', back: 'رجوع', next: 'التالي', previous: 'السابق', retry: 'أعد المحاولة', open: 'فتح', start: 'ابدأ', submit: 'إرسال', loading: 'جارٍ التحميل…',
  outline: 'خطة المقرر', overview: 'نظرة عامة', knowledge: 'المحتوى الأساسي', definitions: 'التعاريف', formulas: 'الصيغ', examples: 'الأمثلة', exercises: 'التمارين', concepts: 'المفاهيم', notes: 'الملاحظات', resources: 'فيديوهات وموارد', chat: 'المساعد الذكي', past_exams: 'امتحانات سابقة',
  lesson: 'درس', chapter: 'فصل', page: 'صفحة', pages: 'صفحات', original: 'الأصل', text: 'النص', explanation: 'الشرح',
  ask_anything: 'اطرح أي سؤال حول هذه المادة…', thinking: 'يفكر…', sources: 'المصادر', not_in_course: 'ليس من مستنداتك',
  level_beginner: 'مبتدئ', level_intermediate: 'متوسط', level_advanced: 'متقدم', level_exam: 'مركّز على الامتحان',
  explain_lesson: 'اشرح هذا الدرس', regenerate: 'أعد الإنشاء', listen: 'استمع', stop: 'إيقاف', save_explanation: 'احفظ الشرح', ask_professor: 'اسأل الأستاذ',
  check_answer: 'تحقق', correct: 'صحيح', incorrect: 'ليس تمامًا', show_answer: 'أظهر الجواب', try_again: 'حاول مجددًا',
  ai_off: 'الذكاء الاصطناعي غير مفعّل على هذا الخادم. القراءة والبحث والبطاقات والتخطيط تعمل؛ الشروحات تحتاج ANTHROPIC_API_KEY.',
  explanation_language: 'لغة الشرح', interface_language: 'لغة الواجهة', theme: 'المظهر', light: 'فاتح', dark: 'داكن', system: 'النظام',
  plan: 'الاشتراك', usage: 'الاستخدام', upgrade: 'ترقية', profile: 'الملف الشخصي', password: 'كلمة المرور', email: 'البريد الإلكتروني', name: 'الاسم',
  sign_in: 'تسجيل الدخول', sign_up: 'إنشاء حساب', forgot: 'نسيت كلمة المرور؟', reset_password: 'إعادة تعيين كلمة المرور',
  know: 'أعرف', dont_know: 'لا أعرف', hard: 'صعب', easy: 'سهل', good: 'جيد', again: 'مرة أخرى',
  no_data: 'لا شيء هنا بعد', exam_date: 'تاريخ الامتحان', hours_per_day: 'ساعات يوميًا', level: 'المستوى الحالي', difficult_chapters: 'الفصول الصعبة',
  readiness: 'الجاهزية', countdown: 'العد التنازلي', day: 'اليوم', tasks: 'المهام', generate_plan: 'أنشئ خطتي', no_guarantee: 'هذه الخطة تساعدك على الاستعداد ولا تضمن نتيجة الامتحان.',
  official: 'امتحان رسمي', ai_generated: 'تدريب من إنشاء الذكاء الاصطناعي', score: 'النتيجة', duration: 'المدة', questions: 'الأسئلة', difficulty: 'الصعوبة', mixed: 'متنوع',
  study_mode: 'وضع الدراسة (الأجوبة ظاهرة)', test_mode: 'وضع الاختبار', time_left: 'الوقت المتبقي', review: 'التصحيح', weak_concepts: 'مفاهيم للعمل عليها', revisit: 'دروس للمراجعة',
  focus: 'تركيز', break: 'استراحة', pomodoro: 'بومودورو', minutes: 'د', sessions: 'الجلسات', this_week: 'هذا الأسبوع',
  highlights: 'التظليلات', bookmarks: 'الإشارات', saved: 'الشروحات المحفوظة', favorites: 'التمارين المفضلة', history: 'سجل الدراسة', all: 'الكل',
};

export const dictionaries = { en, fr, ar };
export const LOCALES = [{ code: 'fr', label: 'Français' }, { code: 'en', label: 'English' }, { code: 'ar', label: 'العربية' }];
export const EXPLAIN_LANGS = [{ code: 'fr', label: 'Français' }, { code: 'en', label: 'English' }, { code: 'ar', label: 'العربية' }, { code: 'darija', label: 'Darija (الدارجة)' }];

export function translator(locale) {
  const d = dictionaries[locale] || fr;
  return (key, vars) => {
    let s = d[key] ?? (TEXT[key] ? (locale === 'en' ? TEXT[key][0] : locale === 'ar' ? TEXT[key][1] : key) : en[key]) ?? key;
    if (vars) for (const [k, v] of Object.entries(vars)) s = s.replaceAll(`{${k}}`, () => v);
    return s;
  };
}
export const isRTL = (locale) => locale === 'ar';
