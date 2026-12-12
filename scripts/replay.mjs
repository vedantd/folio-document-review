import { readFile } from 'node:fs/promises';
import { replay } from '../dist/engine/report.mjs';
import { fingerprint } from '../dist/engine/extract.mjs';

const [file, profile, pdf] = process.argv.slice(2);
if (!file) {
  console.error('Usage: node scripts/replay.mjs RUN.json [northstar|harbor] [SOURCE.pdf]');
  process.exitCode = 2;
} else {
  const report = JSON.parse(await readFile(file, 'utf8'));
  if (pdf && report.sha256 !== await fingerprint(await readFile(pdf)))
    throw Error('PDF digest differs from this report');
  const {path, overall, results} = replay(report, profile);
  console.log(path.policy.name, path.policy.version, overall);
  console.table(results.map(({id, status, evidence}) => ({
    rule: id,
    result: status,
    citations: evidence.length,
    firstPage: evidence[0]?.page ?? '-',
  })));
}
