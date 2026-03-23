import { interviewCovers, mappings } from "@/constants";
import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

const techIconBaseURL = "https://cdn.jsdelivr.net/gh/devicons/devicon/icons";

const normalizeTechName = (tech: string) => {
  const key = tech.toLowerCase().replace(/\.js$/, "").replace(/\s+/g, "");
  return mappings[key as keyof typeof mappings];
};

// Return tech logo URLs without performing network checks during SSR to keep output deterministic
export const getTechLogos = (techArray: string[]) => {
  const results = techArray.map((tech) => {
    const normalized = normalizeTechName(tech) || "tech";
    const url = `${techIconBaseURL}/${normalized}/${normalized}-original.svg`;
    return {
      tech,
      // Use remote CDN URL; if icon 404s, client will fallback visually to local /tech.svg via onError handling
      url,
    };
  });

  return results;
};

// Deterministic selection of an interview cover based on an optional seed.
// Avoids Math.random() during render so server and client output remain stable.
export const getRandomInterviewCover = (seed?: string | number) => {
  const len = interviewCovers.length;
  if (!len) return '/covers/cover-default.png';

  // If no seed provided, fall back to index 0 for deterministic output
  if (seed === undefined || seed === null) {
    return `/covers${interviewCovers[0]}`;
  }

  const s = String(seed);
  // simple hash: sum of char codes
  let hash = 0;
  for (let i = 0; i < s.length; i++) {
    hash = (hash * 31 + s.charCodeAt(i)) >>> 0;
  }
  const idx = hash % len;
  return `/covers${interviewCovers[idx]}`;
};
