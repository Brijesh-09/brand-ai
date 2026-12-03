export type LibraryItem = {
  id: string;
  format: "single" | "carousel" | "story" | "reel";
  topic: string;
  status: string;
  createdAt: string;
  concepts: { id: string; status: string; name: string | null; cover: string | null; slideCount: number }[];
};
