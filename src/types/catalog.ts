export type Paper = {
  id: string;
  title: string;
  year: number;
  banca: string;
  concurso: string;
  orgao: string;
  tipo: string;
  cargo: string;
  escolaridade: string;
  materias: string[];
  sourceUrl?: string;
  attribution?: string;
  notes?: string;
  pdfPath: string;
  answerKeyPath?: string;
  status: 'draft' | 'published';
  rightsConfirmed?: boolean;
  rightsConfirmedBy?: string;
  rightsConfirmedAt?: string;
  createdAt?: string;
  updatedAt?: string;
};

export type SourceCandidate = {
  id: string;
  title: string;
  year: number | null;
  banca: string;
  orgao: string;
  cargo: string;
  url: string;
  status: 'pending' | 'accepted' | 'rejected';
  discoveredAt: string;
  paperId?: string | null;
  documentKind?: 'exam' | 'answer_key' | 'notice' | 'unknown';
};

export type TelegramInboxItem = {
  id: string;
  fromId: string;
  chatId: string;
  messageId: number;
  text: string;
  links: string[];
  fileName: string;
  mimeType: string;
  fileSize: number;
  receivedAt: string;
  status: 'pending';
};

export type DiscoverySettings = {enabled: boolean; terms: string[]; lastRunAt?: string | null};

export type BankQuestion = {
  id: string;
  paperId: string;
  sourceText: string;
  contextText?: string;
  number?: string;
  page?: number;
  adapted: boolean;
  text: string;
  format: 'multiple' | 'true_false';
  options: string[];
  correctAnswer: number | null;
  explanation: string;
  observations?: string;
  correctionReason?: string;
  subject: string;
  topic: string;
  banca: string;
  year: number;
  concurso: string;
  tipo: string;
  orgao: string;
  cargo: string;
  escolaridade: string;
  status: 'draft' | 'published' | 'archived';
  warnings: string[];
  version: number;
  reviewedBy?: string;
  reviewedAt?: string;
  updatedAt?: string;
  createdAt?: string;
};

export type CatalogFilters = Partial<Pick<Paper, 'banca' | 'tipo' | 'orgao' | 'cargo' | 'escolaridade' | 'year'>> & { subject?: string; topic?: string; paperId?: string; search?: string };

export type QuestionFacets = {bancas: string[]; materias: string[]; assuntos: string[]; orgaos: string[]; cargos: string[]; anos: string[]; escolaridades: string[]; tipos: string[]};
export type PaperFacets = Omit<QuestionFacets, 'assuntos'>;

export type Taxonomy = {bancas: string[]; concursos: string[]; orgaos: string[]; tipos: string[]; cargos: string[]; escolaridades: string[]; materias: string[]; assuntos: string[]};

export type BankAttempt = {
  id: string;
  userId: string;
  questionIds: string[];
  snapshot: BankQuestion[];
  answers: Record<string, number>;
  status: 'in_progress' | 'completed';
  score?: number;
  timeTaken?: number;
  createdAt?: string;
  completedAt?: string;
};
export type BankAttemptSummary = Pick<BankAttempt, 'id' | 'userId' | 'questionIds' | 'status' | 'score' | 'timeTaken' | 'createdAt' | 'completedAt'>;
