export type StudyMode = 'learning' | 'exam';
export type StudyDifficultyLevel = 'basic' | 'intermediate' | 'advanced';
export type StudyDifficulty = StudyDifficultyLevel | 'progressive';

export type StudyConfig = {
  mode: StudyMode;
  concurso: string;
  cargo: string;
  banca: string;
  subject: string;
  topic: string;
  quantity: number;
  difficulty: StudyDifficulty;
  edital: string;
  useHistory: boolean;
};

export type StudyQuestion = {
  id: string;
  question: string;
  options: string[];
  subject: string;
  topic: string;
  difficulty: StudyDifficultyLevel;
  source: 'generated_ai';
  selectedAnswer?: number | null;
  isCorrect?: boolean;
  correctAnswer?: number;
  explanation?: string;
  theory?: string;
  optionComments?: string[];
  memoryTip?: string;
  legalVerification?: string;
};

export type StudySession = {
  id: string;
  mode: StudyMode;
  status: 'in_progress' | 'completed';
  config: Omit<StudyConfig, 'edital'> & {edital: string};
  startedAt: string;
  completedAt?: string;
  deadlineAt?: string;
  score?: number;
  selectedAnswers: Record<string, number>;
  markedForReview: string[];
  questions: StudyQuestion[];
  feedback?: Record<string, StudyQuestion>;
};

export type LearningProfile = {
  id: string;
  concurso: string;
  subject: string;
  topic: string;
  totalAttempts: number;
  correctAnswers: number;
  incorrectAnswers: number;
  accuracy: number;
  recentAccuracy: number;
  masteryLevel: 'insufficient_data' | 'priority' | 'review' | 'developing' | 'good' | 'consolidated';
  recurringErrors: number;
  lastStudiedAt: string;
  nextReviewAt: string;
};

export type StudyOverview = {
  profiles: LearningProfile[];
  stats: {totalAnswered: number; totalCorrect: number; sessionsCompleted: number; totalTimeSeconds: number};
  attempts: {id: string; mode: StudyMode; status: 'in_progress' | 'completed'; score?: number; completedAt?: string; concurso: string; subject: string}[];
};
