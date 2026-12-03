import english from "@/messages/en.json";

export const projectRegistry = {
  "coming-soon": {
    ...english.home.projects.upcoming,
    elementId: "project-coming-soon",
    href: null,
  },
  muji: {
    ...english.home.projects.muji,
    elementId: "project-muji",
    href: "https://konatsukoko.com/muji",
  },
  redline: {
    ...english.home.projects.redline,
    elementId: "project-redline",
    href: null,
  },
  nypl: {
    ...english.home.projects.nypl,
    elementId: "project-nypl",
    href: "https://konatsukoko.com/nypl",
  },
} as const;

export type ProjectId = keyof typeof projectRegistry;

export function projectMessageKey(project: ProjectId) {
  return project === "coming-soon" ? "upcoming" : project;
}

export function isProjectId(value: unknown): value is ProjectId {
  return typeof value === "string" && Object.hasOwn(projectRegistry, value);
}

export const approvedProjectLinks = {
  "/muji": { href: projectRegistry.muji.href, label: projectRegistry.muji.linkLabel },
  "/nypl": { href: projectRegistry.nypl.href, label: projectRegistry.nypl.linkLabel },
} as const;

export function isApprovedProjectPath(path: string): path is keyof typeof approvedProjectLinks {
  return Object.hasOwn(approvedProjectLinks, path);
}

export const resumeUrl = "https://drive.google.com/file/u/2/d/1YetGrWqdIx2NNqWrOicrqhrlD6vKiFXW/view?usp=sharing";

export const portfolioSections = {
  introduction: { title: "Introduction", elementId: "intro-title" },
  "selected-works": { title: "Selected Works", elementId: "selected-works" },
} as const;

export type SectionId = keyof typeof portfolioSections;

export function isSectionId(value: unknown): value is SectionId {
  return typeof value === "string" && Object.hasOwn(portfolioSections, value);
}
