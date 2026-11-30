// Builds docs/screenshots/AUDIT.md from the measured JSON, so the report can
// never drift from the frames it describes.
import { readFileSync, writeFileSync, mkdirSync, readdirSync } from 'node:fs';

const shots = readdirSync('tools/shots').filter(f => f.endsWith('.png') && !f.startsWith('contact')).sort();
const a = JSON.parse(readFileSync('tools/px-judge.json'));
const b = JSON.parse(readFileSync('tools/px-judge2.json'));
const M = new Map(a.map(r => [r.file, r])), Q = new Map(b.map(r => [r.file, r]));
const pct = v => (v * 100).toFixed(1);

let md = `# 100-frame pixel audit\n\n`;
md += `Frames: \`tools/shots/\` (1440x810, real renderer output, continuous level director).\n`;
md += `Measured by \`tools/px-judge.mjs\` + \`tools/px-judge2.mjs\`; regenerate with \`node tools/px-shots.mjs tools/shots 100\`.\n\n`;

md += `## Frame table\n\n| # | frame | luma | sd | ink% | edge% | mud% | light% | chroma% |\n|---:|---|---:|---:|---:|---:|---:|---:|---:|\n`;
for (const f of shots) {
  const r = M.get(f), q = Q.get(f);
  md += `| ${f.slice(0, 3)} | ${f.slice(4, -4)} | ${r.mean.toFixed(3)} | ${r.sd.toFixed(3)} | ${pct(r.ink)} | ${pct(r.edges)} | ${pct(q.mud)} | ${pct(q.light)} | ${pct(q.chroma)} |\n`;
}
const avg = k => [M, Q].map(m => [...m.values()]).length;
const mean = (arr) => arr.reduce((s, x) => s + x, 0) / arr.length;
const A = [...M.values()], B = [...Q.values()];
md += `\n**Averages:** luma ${mean(A.map(r => r.mean)).toFixed(3)} · contrast sd ${mean(A.map(r => r.sd)).toFixed(3)} · ink ${pct(mean(A.map(r => r.ink)))}% · edges ${pct(mean(A.map(r => r.edges)))}% · mud band ${pct(mean(B.map(r => r.mud)))}% · light ${pct(mean(B.map(r => r.light)))}%\n\n`;
writeFileSync('/tmp/audit-head.md', md);
console.log('wrote head', md.length, 'bytes');
