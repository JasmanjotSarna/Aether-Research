/**
 * Layout planning for the exported PDF.
 *
 * The public contract keeps the familiar 450-words-per-page heuristic for
 * display (`wordBudgetForSpec`). The real renderer is denser: a standard A4
 * body page holds roughly 580–600 words at the typography in `render.ts`, and
 * a compact page (used for 4 pages or fewer, with the cover folded into the
 * first page) holds roughly 700. This module converts a requested *total* page
 * count — cover, references and research log included — into the number of
 * body words the writer should target.
 *
 * The numbers below are deliberately conservative: it is easier to expand a
 * slightly short draft than to publish a paper that silently overshoots the
 * approved length. The renderer remains the authority; the agent re-renders
 * and corrects within a bounded tolerance after writing.
 */

export const COMPACT_MAX_PAGES = 4;

/** Measured body words per page at the standard and compact typographies. */
export const STANDARD_BODY_WORDS_PER_PAGE = 630;
export const COMPACT_BODY_WORDS_PER_PAGE = 700;

/** Minimum useful body length, so a one-page brief is still a paper. */
const MIN_BODY_WORDS = 420;
/** Hard ceiling for a single run; the contract allows a 100-page outline. */
const MAX_BODY_WORDS = 80_000;

export interface LayoutProfile {
  /** Total requested pages, including cover, references and research log. */
  pages: number;
  /** Compact typography and no separate cover page. */
  compact: boolean;
  /** Body words the page at the chosen typography. */
  wordsPerPage: number;
  /** Pages consumed by cover, references and research log. */
  extrasPages: number;
  /** Content pages the body should fill. */
  bodyPages: number;
  /** Body words the writer should target. */
  bodyWordTarget: number;
  /** True when a single completion cannot reliably hold this body. */
  sectioned: boolean;
}

function clampPages(value: number): number {
  if (!Number.isFinite(value)) return 1;
  return Math.max(1, Math.min(100, Math.round(value)));
}

function clampWords(value: number): number {
  if (!Number.isFinite(value)) return MIN_BODY_WORDS;
  return Math.max(MIN_BODY_WORDS, Math.min(MAX_BODY_WORDS, Math.round(value)));
}

/**
 * Extra pages taken by non-body material. References grow with the source
 * count but are capped so a large bibliography cannot consume the whole
 * brief. Compact exports fold the cover into page one and compress the
 * reference list and research log.
 */
export function extrasPagesFor(pages: number, sourceCount: number): number {
  const sources = Math.max(0, sourceCount);
  const total = clampPages(pages);
  if (total <= COMPACT_MAX_PAGES) {
    return Math.min(1.15, 0.55 + sources / 26);
  }
  return Math.min(3.5, 2 + sources / 8);
}

export interface LayoutOptions {
  /**
   * An explicit word count from the user. It overrides the page-derived body
   * target while the page count still governs the physical PDF.
   */
  wordCount?: number;
}

export function layoutProfile(
  pages: number,
  sourceCount: number,
  options: LayoutOptions = {}
): LayoutProfile {
  const total = clampPages(pages);
  const compact = total <= COMPACT_MAX_PAGES;
  const wordsPerPage = compact
    ? COMPACT_BODY_WORDS_PER_PAGE
    : STANDARD_BODY_WORDS_PER_PAGE;
  const extrasPages = extrasPagesFor(total, sourceCount);
  const bodyPages = Math.max(0.6, total - extrasPages);
  const derived = clampWords(bodyPages * wordsPerPage);
  const bodyWordTarget =
    options.wordCount !== undefined && options.wordCount > 0
      ? clampWords(options.wordCount)
      : derived;

  return {
    pages: total,
    compact,
    wordsPerPage,
    extrasPages: Math.round(extrasPages * 100) / 100,
    bodyPages: Math.round(bodyPages * 100) / 100,
    bodyWordTarget,
    sectioned: !compact || bodyWordTarget > 1_400,
  };
}

/**
 * A section target that shares the body budget by weight. The last section is
 * not forced to absorb rounding error; the writer's correction loop measures
 * the assembled paper, not each arithmetic remainder.
 */
export function shareBodyWords(bodyWords: number, weight: number): number {
  return Math.max(90, Math.round(Math.max(1, bodyWords) * weight));
}

/**
 * Split one section across several calls when its share exceeds what a free
 * provider can emit in one completion. Keeping each call below ~1,100 words
 * leaves room for reasoning tokens on Groq's 2,048-token output cap.
 */
export function splitSectionWords(bodyWords: number, maxWordsPerCall = 1_100): number[] {
  const words = Math.max(90, Math.round(bodyWords));
  const cap = Math.max(180, Math.round(maxWordsPerCall));
  if (words <= cap) return [words];
  const parts = Math.ceil(words / cap);
  const base = Math.floor(words / parts);
  const remainder = words - base * parts;
  return Array.from({ length: parts }, (_, index) => base + (index < remainder ? 1 : 0));
}

/** Convert a requested total page count into an approximate body word count. */
export function bodyWordTargetForPages(pages: number, sourceCount: number): number {
  return layoutProfile(pages, sourceCount).bodyWordTarget;
}
