"use client";

import { useState } from "react";
import { SlideViewer } from "@/components/generation/slide-viewer";
import type { SlideFile } from "@/lib/schemas";

export function SharedSlides({ slides, alt, vertical }: { slides: SlideFile[]; alt: string; vertical: boolean }) {
  const [index, setIndex] = useState(0);
  return <SlideViewer slides={slides} alt={alt} index={index} onIndex={setIndex} vertical={vertical} />;
}
