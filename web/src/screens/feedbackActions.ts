export type FeedbackAction = "like" | "in-library" | "exclude" | "undo";

export function feedbackActions(judgement: { liked: boolean; excluded: boolean }): FeedbackAction[] {
  if (judgement.liked) return ["in-library"];
  if (judgement.excluded) return ["undo"];
  return ["like", "exclude"];
}
