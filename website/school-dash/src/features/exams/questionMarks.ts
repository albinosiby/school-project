// Question-wise marks. A paper created from a grade's assessment plan carries its qn paper marking scheme
// (`exm_papers.pattern`: sections of questions, each worth the same marks, of which `attempt` count). A mark then holds
// what the student scored in each question: `exm_marks.questions = {[section key]: [score | null, …]}` (one entry per
// question of the section; null = not attempted). The theory marks are derived from it: in each section the best
// `attempt` scores count. The same rule is implemented in functions/questionMarks.js and in the apps.
import type { PaperSection } from "./assessmentPlan";

export type QuestionScores = Record<string, (number | null)[]>;
export type SectionScore = {
  key: string; name: string;
  /** marks the section is out of (attempt × marks) and what counted towards the total */
  max: number; scored: number;
  /** questions the student attempted, of the section's; and how many of them count (at most `attempt`) */
  attempted: number; questions: number; counted: number;
  /** per question: its score (null = not attempted) and whether it counts */
  rows: { n: number; score: number | null; counts: boolean }[];
};
export type PatternScore = { total: number; max: number; attempted: number; questions: number; sections: SectionScore[] };

/** A section's scores, padded or cut to its number of questions. */
export const sectionAnswers = (section: PaperSection, scores: QuestionScores | undefined | null): (number | null)[] =>
  Array.from({ length: section.questions }, (_, i) => { const v = scores?.[section.key]?.[i]; return typeof v === "number" && Number.isFinite(v) ? v : null; });

/** What a student scored on a paper, section by section: in each, the best `attempt` answers count. */
export function patternScore(pattern: PaperSection[], scores: QuestionScores | undefined | null): PatternScore {
  let question = 0;
  const sections = pattern.map((section): SectionScore => {
    const answers = sectionAnswers(section, scores);
    const best = answers.map((score, i) => ({ score, i })).filter((a) => a.score !== null).sort((a, b) => b.score! - a.score! || a.i - b.i).slice(0, section.attempt);
    const counting = new Set(best.map((a) => a.i));
    return {
      key: section.key, name: section.name, max: section.attempt * section.marks, scored: best.reduce((sum, a) => sum + a.score!, 0),
      attempted: answers.filter((a) => a !== null).length, questions: section.questions, counted: best.length,
      rows: answers.map((score, i) => ({ n: ++question, score, counts: counting.has(i) })),
    };
  });
  return {
    total: sections.reduce((sum, s) => sum + s.scored, 0), max: sections.reduce((sum, s) => sum + s.max, 0),
    attempted: sections.reduce((sum, s) => sum + s.attempted, 0), questions: sections.reduce((sum, s) => sum + s.questions, 0), sections,
  };
}

/** Whether any question has a score. */
export const hasScores = (pattern: PaperSection[], scores: QuestionScores | undefined | null) => pattern.some((s) => sectionAnswers(s, scores).some((v) => v !== null));

/** What is wrong with the scores, or "": a score below 0, above the question's marks, or not a whole number (as all marks are). */
export function scoresError(pattern: PaperSection[], scores: QuestionScores): string {
  let question = 0;
  for (const section of pattern) for (const score of sectionAnswers(section, scores)) {
    question++;
    if (score !== null && (score < 0 || score > section.marks)) return `Question ${question} (${section.name}) is out of ${section.marks}`;
    if (score !== null && !Number.isInteger(score)) return `Question ${question} (${section.name}) must be a whole number`;
  }
  return "";
}

/** The scores as stored: one array per section of the pattern, each as long as the section. */
export const cleanScores = (pattern: PaperSection[], scores: QuestionScores): QuestionScores =>
  Object.fromEntries(pattern.map((section) => [section.key, sectionAnswers(section, scores)]));
