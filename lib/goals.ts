/** Primary Instagram goal a brand picks during onboarding. Shared by UI and prompts. */
export const GOALS = [
  {
    id: "sales",
    label: "Get more sales",
    hint: "Turn followers into customers",
    strategy:
      "Drive purchase intent without hard selling. Make the outcome, value and proof obvious: problem → solution, before/after transformations, the product or service in real use, objection-busting, 'how it works', specific benefits and concrete details from the brand facts. The viewer should finish wanting it, without being told to buy.",
    captionEnding: "End the caption with one low-friction next step that fits the brand (e.g. 'DM us \"<keyword>\" and we'll send…', 'link in bio', 'save this for when you…'). Never on the image.",
  },
  {
    id: "reach",
    label: "Reach new people",
    hint: "Get discovered and shared",
    strategy:
      "Maximise shares and discovery by people who don't follow the brand yet. Use bold, surprising or contrarian hooks, relatable truths, myth-busting, 'what nobody tells you about…', and visually striking ideas. Make it something people send to a friend.",
    captionEnding: "End the caption by inviting a share or tag (e.g. 'Send this to someone who…').",
  },
  {
    id: "engagement",
    label: "Boost engagement",
    hint: "More saves, comments and shares",
    strategy:
      "Maximise saves and comments. Make it genuinely useful and saveable (checklists, step-by-step guides, mistakes to avoid, comparisons) or opinion-sparking (this-or-that, hot takes, questions the audience cares about).",
    captionEnding: "End the caption with one specific question the audience will want to answer, or a reason to save the post.",
  },
  {
    id: "trust",
    label: "Build trust",
    hint: "Show expertise and credibility",
    strategy:
      "Build credibility and authority. Share expert insight, behind-the-scenes craft and process, principles, lessons learned, and specific facts from the brand brief (never invented). Show, don't claim.",
    captionEnding: "End the caption with a soft invitation to follow for more, or a question about the reader's own experience.",
  },
] as const;

export type GoalId = (typeof GOALS)[number]["id"];
export const GOAL_IDS = GOALS.map((g) => g.id) as [GoalId, ...GoalId[]];
export const DEFAULT_GOAL: GoalId = "engagement";

export function goalById(id: string | null | undefined) {
  return GOALS.find((g) => g.id === id) ?? GOALS.find((g) => g.id === DEFAULT_GOAL)!;
}
