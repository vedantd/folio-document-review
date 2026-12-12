import { EXTRACTOR, MAX_PAGES, checkedPage } from './extract.mjs';
import { evaluate } from './evaluate.mjs';

export const SCHEMA = 'folio-run/1';

export function reportFor({hash, pages, chunks, workers, run, times, cached}) {
  return {
    schema: SCHEMA, sha256: hash, pageCount: pages.length, extractor: EXTRACTOR,
    pages, chunks, workers, run, times, cached,
  };
}

/**
 * Replay the observations without reparsing a PDF. Do not trust serialized
 * decisions, paths, or code lists. The local policy registry selects the rules.
 * This is a reproducibility aid. A digest does not authenticate the report.
 */
export function replay(report, profile = report.run.path.profile) {
  const {pages, pageCount, run} = report;
  if (report.schema !== SCHEMA || report.extractor !== EXTRACTOR ||
      !/^[0-9a-f]{64}$/.test(report.sha256) || !Array.isArray(pages) ||
      pages.length !== pageCount || pageCount < 1 || pageCount > MAX_PAGES)
    throw Error('Invalid or incompatible run');
  const checked = pages.map((page, i) => checkedPage(page, i+1));
  const result = evaluate(checked, profile, run.path.type, run.request);
  if (profile === run.path.profile && result.path.policy.version !== run.path.policy.version)
    throw Error('Policy version unavailable');
  return result;
}
