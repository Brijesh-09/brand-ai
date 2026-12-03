import type { ContentFormat } from "@/lib/schemas";
import { goalById, type GoalId } from "@/lib/goals";

/**
 * Goal playbooks: how a social strategist plays each goal. Used by idea generation and the
 * design engine so copy, structure, format and the caption's next step serve one objective.
 */
export type GoalPlaybook = {
  goal: GoalId;
  /** What success looks like on Instagram for this goal. */
  objective: string;
  /** Instagram signals this goal optimises for. */
  signals: string[];
  strategies: string[];
  storytelling: string[];
  hooks: string[];
  /** Caption-only next steps (never on the design). */
  ctas: string[];
  /** Format preference, best first, with the reason. */
  formats: { format: ContentFormat; why: string }[];
  avoid: string[];
};

export const PLAYBOOKS: Record<GoalId, GoalPlaybook> = {
  sales: {
    goal: "sales",
    objective: "Move followers from interest to purchase intent by making value, fit and proof obvious.",
    signals: ["DMs and keyword replies", "profile and link taps", "saves of product content"],
    strategies: [
      "Show the product or service solving a specific customer problem",
      "Handle one buying objection per post (price, quality, fit, time, trust)",
      "Make the process and what's included concrete so buying feels low-risk",
      "Compare the right choice with the common wrong choice",
      "Show real use and details only this business offers",
    ],
    storytelling: ["Problem → cost of ignoring it → how it's solved → what you get", "Before → what changed → after", "Question buyers ask → honest answer → proof from brand facts"],
    hooks: ["Name the buyer's exact situation", "Reveal what most buyers get wrong", "Answer the question they're afraid to ask", "Show the detail that justifies the choice"],
    ctas: ['Invite a DM with a keyword ("DM us FLUTED for the finish guide")', "Point to the link in bio for the full range", "Invite a save for when they're ready to choose"],
    formats: [
      { format: "carousel", why: "room to handle objections and show detail" },
      { format: "reel", why: "shows the product in use and transformations" },
      { format: "single", why: "one sharp benefit or proof point" },
      { format: "story", why: "low-friction replies and DMs" },
    ],
    avoid: ["discounts or offers that aren't in the brand facts", "pushy urgency", "price claims"],
  },
  reach: {
    goal: "reach",
    objective: "Get discovered by people who don't follow the brand yet: optimise for shares, sends and non-follower views.",
    signals: ["shares and sends", "watch time and replays", "non-follower reach"],
    strategies: [
      "Lead with a bold, surprising or contrarian truth from the industry",
      "Make it relatable enough that people send it to someone",
      "Bust a common myth the audience believes",
      "Ride a timely moment (season, festival, cultural event) with a brand-specific twist",
      "Use visually striking, pattern-breaking imagery",
    ],
    storytelling: ["Pattern interrupt → payoff in 3 seconds → shareable takeaway", "Myth → why it's wrong → what's true", "Relatable moment → twist → 'this is so us' ending"],
    hooks: ["Contrarian statement", "'Nobody tells you…'", "Unexpected comparison", "Relatable confession from the audience's point of view"],
    ctas: ["Invite a send or tag ('Send this to someone who…')", "Invite a follow for the series"],
    formats: [
      { format: "reel", why: "the format Instagram shows most to non-followers" },
      { format: "carousel", why: "swipes and re-shows boost distribution" },
      { format: "single", why: "a striking, shareable statement" },
      { format: "story", why: "keeps new followers warm" },
    ],
    avoid: ["inside jokes only followers get", "slow builds", "generic motivation"],
  },
  engagement: {
    goal: "engagement",
    objective: "Earn saves, comments and shares from the existing audience with genuinely useful or opinion-sparking content.",
    signals: ["saves", "comments", "shares to stories"],
    strategies: [
      "Make it reference-worthy: checklists, guides, frameworks, mistakes to avoid",
      "Ask for an opinion the audience actually has (this-or-that, rankings, hot takes)",
      "Invite the audience to share their own situation or choice",
      "Break a topic into a series people come back for",
    ],
    storytelling: ["Promise → numbered steps → recap to save", "Two options → trade-offs → 'which are you?'", "Mistake → why it happens → fix"],
    hooks: ["'Save this before you…'", "'Which one would you pick?'", "'X mistakes we see every week'", "A specific number of steps or tips"],
    ctas: ["Ask one specific question to answer in the comments", "Give a reason to save the post", "Invite them to share their pick"],
    formats: [
      { format: "carousel", why: "the most saved format on Instagram" },
      { format: "story", why: "polls, questions and quick replies" },
      { format: "single", why: "this-or-that and opinion prompts" },
      { format: "reel", why: "quick tips people rewatch" },
    ],
    avoid: ["engagement bait without value ('comment YES')", "vague questions"],
  },
  trust: {
    goal: "trust",
    objective: "Build credibility and authority so the audience believes the brand is the expert and chooses it when ready.",
    signals: ["saves", "profile visits", "follows from content"],
    strategies: [
      "Show the craft, process and standards behind the work",
      "Share principles, opinions and lessons that reveal expertise",
      "Explain how to judge quality in this category",
      "Introduce the people and values behind the brand (only facts provided)",
      "Use real facts from the brand brief as proof; never invent results",
    ],
    storytelling: ["Behind the scenes → why we do it this way → what it means for you", "Principle → example → takeaway", "How to spot quality → what to check → what we do"],
    hooks: ["'How we…' / 'Why we never…'", "The standard most skip", "An insider detail of the process", "'What 10 years of X taught us' only if the fact is provided"],
    ctas: ["Invite a follow for more behind the scenes", "Ask about the reader's own experience", "Invite questions for a future post"],
    formats: [
      { format: "carousel", why: "space to teach and show expertise" },
      { format: "reel", why: "process and craft in motion" },
      { format: "single", why: "one principle or standard" },
      { format: "story", why: "candid behind the scenes" },
    ],
    avoid: ["invented testimonials, clients, awards or numbers", "boasting without showing"],
  },
};

export function playbookFor(goal: string | null | undefined): GoalPlaybook {
  return PLAYBOOKS[goalById(goal).id];
}

/** Compact prompt text for a playbook. */
export function playbookBrief(goal: string | null | undefined) {
  const p = playbookFor(goal);
  return `GOAL PLAYBOOK — ${goalById(goal).label}
Objective: ${p.objective}
Optimise for: ${p.signals.join(", ")}
Strategies: ${p.strategies.join("; ")}
Story structures: ${p.storytelling.join(" | ")}
Hook styles: ${p.hooks.join("; ")}
Caption next steps (never on the design): ${p.ctas.join("; ")}
Best formats: ${p.formats.map((f) => `${f.format} (${f.why})`).join(", ")}
Avoid: ${p.avoid.join("; ")}`;
}
