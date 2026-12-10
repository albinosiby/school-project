// Question-wise marks (the same rule as school-dash/src/features/exams/questionMarks.ts and the apps): a paper with a
// qn paper marking scheme (`exm_papers.pattern`: sections of `questions` worth `marks` each, of which `attempt` count)
// has marks that hold each question's score, `exm_marks.questions = {[section key]: [score | null, …]}` (null = not
// attempted). In each section the best `attempt` scores count.
const num = (v) => (typeof v === "number" && Number.isFinite(v) ? v : null);

/** The paper's marking scheme, cleaned ([] when it has none or is grade-only). */
function patternOf(paper) {
  if (!paper || paper.assessmentMode === "grade" || !Array.isArray(paper.pattern)) return [];
  return paper.pattern.filter((s) => s && typeof s.key === "string" && Number(s.questions) > 0)
    .map((s) => ({ key: s.key, name: String(s.name ?? ""), questions: Math.floor(Number(s.questions)), marks: Number(s.marks) || 0, attempt: Math.min(Math.floor(Number(s.attempt) || 0), Math.floor(Number(s.questions))) }));
}

/** What a student scored, section by section; null when the paper has no scheme or no question was scored. */
function questionResult(paper, mark) {
  const pattern = patternOf(paper);
  const scores = mark && mark.questions && typeof mark.questions === "object" ? mark.questions : null;
  if (!pattern.length || !scores) return null;
  let n = 0, any = false;
  const sections = pattern.map((section) => {
    const answers = Array.from({ length: section.questions }, (_, i) => num(Array.isArray(scores[section.key]) ? scores[section.key][i] : null));
    const best = answers.map((score, i) => ({ score, i })).filter((a) => a.score !== null).sort((a, b) => b.score - a.score || a.i - b.i).slice(0, section.attempt);
    const counting = new Set(best.map((a) => a.i));
    if (best.length) any = true;
    return {
      key: section.key, name: section.name, marks: section.marks, attempt: section.attempt, max: section.attempt * section.marks,
      scored: best.reduce((sum, a) => sum + a.score, 0), attempted: answers.filter((a) => a !== null).length,
      questions: answers.map((score, i) => ({ n: ++n, score, counts: counting.has(i) })),
    };
  });
  if (!any) return null;
  return {
    total: sections.reduce((sum, s) => sum + s.scored, 0), max: sections.reduce((sum, s) => sum + s.max, 0),
    attempted: sections.reduce((sum, s) => sum + s.attempted, 0), count: n, sections,
  };
}

module.exports = { patternOf, questionResult };
