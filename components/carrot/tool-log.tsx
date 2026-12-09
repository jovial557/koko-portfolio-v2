import { useLocale, useTranslations } from "next-intl";
import { portfolioSections, projectRegistry, projectMessageKey, resumeUrl, type ProjectId } from "@/lib/carrot/project-links";
import type { ToolEntry } from "@/lib/carrot/tool-contract";
import styles from "./carrot.module.css";

type Action = { label: string } & ({ href: string } | { elementId: string } | { project: ProjectId });

function describe(
  entry: ToolEntry,
  t: ReturnType<typeof useTranslations<"carrot.tools">>,
  projects: ReturnType<typeof useTranslations<"home.projects">>,
): { command: string; status: string; action?: Action } {
  if ("rejected" in entry) return { command: entry.rejected, status: t("rejected") };

  const { result } = entry;
  if ("project" in result) {
    const { href } = projectRegistry[result.project];
    const key = projectMessageKey(result.project);
    const title = projects(`${key}.title`);
    const description = projects(`${key}.description`);
    const command = `${result.name}("${result.project}")`;
    if (result.name === "recommendProject") {
      return { command, status: t("recommendation", { title, description }), action: { label: t("guide", { title }), project: result.project } };
    }
    if (result.name === "highlightProject") {
      return { command, status: t("found", { title }), action: { label: t("guide", { title }), project: result.project } };
    }
    return href
      ? { command, status: t("found", { title }), action: { label: t("open", { title }), href } }
      : { command, status: t("noLink") };
  }
  if (result.name === "scrollToSection") {
    const { elementId } = portfolioSections[result.section];
    const title = t(result.section === "introduction" ? "introduction" : "selectedWorks");
    return {
      command: `scrollToSection("${result.section}")`,
      status: t("found", { title }),
      action: { label: t("goTo", { title }), elementId },
    };
  }
  if (result.name === "openResume") {
    return {
      command: "openResume()",
      status: t("resumeFound"),
      action: { label: t("openResume"), href: resumeUrl },
    };
  }
  return { command: "showContact()", status: t("noContact") };
}

export function ToolLog({ entries, reduced, ready, onGuide }: {
  entries: ToolEntry[];
  reduced: boolean;
  ready: boolean;
  onGuide: (project: ProjectId) => void;
}) {
  const t = useTranslations("carrot.tools");
  const projects = useTranslations("home.projects");
  // The function-call label is English code; in Japanese it only gets in the way.
  const showCommand = useLocale() !== "ja";

  function reveal(elementId: string) {
    document.getElementById(elementId)?.scrollIntoView({ behavior: reduced ? "instant" : "smooth", block: "center" });
  }

  return (
    <ul className={styles.toolLog} aria-label={t("results")}>
      {entries.map((entry) => {
        const { command, status, action } = describe(entry, t, projects);
        return (
          <li key={entry.id}>
            {showCommand && <code>{command}</code>}
            <div data-locale-text>{("rejected" in entry || ("result" in entry && entry.result.name === "showContact")) ? "·" : "✓"} {status}</div>
            {ready && action && ("href" in action ? (
              <a data-locale-text href={action.href} target="_blank" rel="noopener noreferrer">{action.label} ↗</a>
            ) : (
              <button data-locale-text type="button" onClick={() => "project" in action ? onGuide(action.project) : reveal(action.elementId)}>{action.label} ↓</button>
            ))}
          </li>
        );
      })}
    </ul>
  );
}
