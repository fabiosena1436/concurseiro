export const visibleQuestion = q => ({id: q.id, question: q.question, options: q.options, subject: q.subject, topic: q.topic, difficulty: q.difficulty, source: q.source});

export const answerDetails = (q, answer) => ({
  ...visibleQuestion(q),
  selectedAnswer: answer?.selectedAnswer ?? null,
  isCorrect: answer?.isCorrect ?? false,
  correctAnswer: q.correctAnswer,
  explanation: q.explanation,
  theory: q.theory,
  optionComments: q.optionComments,
  memoryTip: q.memoryTip,
});

export const readSession = row => {
  const questions = row.questions;
  const answers = row.responses ?? {};
  const completed = row.status === 'completed';
  return {
    id: row.id,
    mode: row.mode,
    status: row.status,
    config: row.config,
    startedAt: row.created_at,
    completedAt: row.completed_at,
    deadlineAt: row.deadline_at,
    score: row.score === null ? undefined : Number(row.score),
    markedForReview: row.marked_for_review ?? [],
    selectedAnswers: Object.fromEntries(Object.entries(answers).map(([id, value]) => [id, value.selectedAnswer])),
    questions: completed ? questions.map(q => answerDetails(q, answers[q.id])) : questions.map(visibleQuestion),
    ...(row.mode === 'learning' && !completed ? {feedback: Object.fromEntries(questions.filter(q => answers[q.id]).map(q => [q.id, answerDetails(q, answers[q.id])]))} : {}),
  };
};

export const masteryLevel = (recent, minimum = 5, thresholds = [50, 70, 85, 95], sessionCount = 1) => {
  if (recent.length < minimum) return 'insufficient_data';
  const accuracy = recent.filter(Boolean).length / recent.length * 100;
  if (accuracy < thresholds[0]) return 'priority';
  if (accuracy < thresholds[1]) return 'review';
  if (accuracy < thresholds[2]) return 'developing';
  if (accuracy < thresholds[3] || sessionCount < 2) return 'good';
  return 'consolidated';
};

export const normalizeQuestion = value => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR').replace(/[^a-z0-9]+/g, ' ').trim();

export const isLegalSubject = value => /direito|jur[ií]dic|legisla|constitui|\bleis?\b/i.test(value);

export const nextProgressiveIndex = (questions, answeredIds, currentIndex, isCorrect) => {
  const rank = {basic: 0, intermediate: 1, advanced: 2};
  const current = questions[currentIndex];
  if (!current) return null;
  const target = Math.max(0, Math.min(2, rank[current.difficulty] + (isCorrect ? 1 : -1)));
  let best = null;
  let distance = Infinity;
  questions.forEach((question, index) => {
    if (answeredIds.has(question.id) || index === currentIndex) return;
    const nextDistance = Math.abs(rank[question.difficulty] - target);
    if (nextDistance < distance) {best = index; distance = nextDistance;}
  });
  return best;
};
