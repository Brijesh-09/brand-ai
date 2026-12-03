import { goalById } from "@/lib/goals";
import type { ContentFormat, ContentIdea } from "@/lib/schemas";
import { patternById } from "./patterns";
import { playbookFor } from "./playbooks";

/**
 * The strategy behind a selected idea, handed to the creative director so copy, imagery,
 * theme, composition, motion and the caption's next step all serve the same objective.
 */
export function strategyBrief(idea: ContentIdea | null | undefined, goal: string | null, format: ContentFormat) {
  const g = goalById(idea?.goal ?? goal);
  const playbook = playbookFor(g.id);
  const pattern = patternById(idea?.patternId);
  const lines = [
    `STRATEGY (every design decision must serve this):`,
    `Goal: ${g.label}. ${playbook.objective}`,
    idea?.objective ? `Marketing objective: ${idea.objective}` : null,
    pattern
      ? `Content pattern: ${pattern.name} — ${pattern.summary}\nStory structure: ${pattern.story}\nHook structures: ${pattern.hooks.join(" | ")}\nPattern visual direction: ${pattern.visual} Compositions that suit it (use when the theme allows): ${pattern.compositions.join(", ")}.`
      : `Story structures for this goal: ${playbook.storytelling.join(" | ")}`,
    idea?.hook ? `Planned hook (refine, keep its intent): ${idea.hook}` : null,
    idea?.visual ? `Planned visual direction: ${idea.visual}` : null,
    idea?.trend
      ? `Built around ${idea.trend.kind === "seasonal" ? "the seasonal moment" : idea.trend.kind === "live" ? "the verified trending topic" : "the verified news story"} "${idea.trend.title}"${idea.trend.date ? ` (${idea.trend.date})` : ""}. Only its title is known: you may name it, but never claim what it says, predicts or found, and never invent statistics, dates, offers or details about it. Make the brand's own point of view the substance.`
      : null,
    `Caption next step (caption only, never on the design): ${idea?.cta ?? playbook.ctas[0]}`,
    format === "reel" ? `Motion: pace the scenes to the story structure — hook scene fast and bold, then let the payoff breathe.` : null,
  ];
  return lines.filter(Boolean).join("\n");
}
