export interface StudySubject {
  id: string;
  name: string;
  slug: string;
  overview?: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface StudyCard {
  id: string;
  subjectId: string;
  front: string;
  back: string;
  easinessFactor: number;
  intervalDays: number;
  repetitions: number;
  dueDate: Date;
  createdAt: Date;
  updatedAt: Date;
}

export interface ReviewRatingInput {
  cardId: string;
  rating: number; // 0 to 5 (SM-2 standard)
}

export interface QuizQuestion {
  id: string;
  subjectId: string;
  cardId?: string;
  question: string;
  answer: string;
  explanation: string;
  commonMisconception?: string;
}

export interface QuizResult {
  id: string;
  subjectId: string;
  score: number;
  totalQuestions: number;
  details?: Record<string, unknown>;
  createdAt: Date;
}

export interface ExplanationResult {
  topic: string;
  fact: string;
  example: string;
  misconception: string;
  checkQuestion: string;
  sourceCitation: string;
  grounded: boolean;
}

export interface SubjectProgress {
  subject: StudySubject;
  totalCards: number;
  dueCards: number;
  reviewedCards: number;
  retentionRate: number;
  quizzesTaken: number;
  averageQuizScore: number;
}
