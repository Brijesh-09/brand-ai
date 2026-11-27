export type LibraryItem = {
  id: string;
  format: "single" | "carousel";
  topic: string;
  status: string;
  createdAt: string;
  concepts: { id: string; status: string; name: string | null; cover: string | null; slideCount: number }[];
};
