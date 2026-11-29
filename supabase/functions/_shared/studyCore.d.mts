import type {StudyDifficultyLevel} from '../../../src/types/study';
export function nextProgressiveIndex(questions: Array<{id: string; difficulty: StudyDifficultyLevel}>, answeredIds: Set<string>, currentIndex: number, isCorrect: boolean): number | null;
