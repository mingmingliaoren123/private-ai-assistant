#!/usr/bin/env bash
set -euo pipefail
PACKAGE_ROOT="${1:?OpenClaw package directory is required}"
node - "$PACKAGE_ROOT" <<'NODE'
const fs=require('fs'),path=require('path');
const root=path.join(process.argv[2],'dist');
const files=fs.readdirSync(root).filter(name=>/^logger-.*\.js$/.test(name));
let matched=0;
for(const name of files){
  const file=path.join(root,name);
  let source=fs.readFileSync(file,'utf8');
  if(!source.includes('function pruneOldRollingLogs(dir)'))continue;
  matched++;
  if(!source.includes('// A100: retain 30 calendar dates in the managed log directory.')) {
  const original='function pruneOldRollingLogs(dir) {\n\ttry {';
  const replacement=`function pruneOldRollingLogs(dir) {
\t// A100: retain 30 calendar dates in the managed log directory.
\tif (process.env.A100_OPENCLAW_LOG_DIR && path.resolve(dir) === path.resolve(process.env.A100_OPENCLAW_LOG_DIR)) {
\t\ttry {
\t\t\tconst now = new Date();
\t\t\tconst cutoff = new Date(now.getFullYear(), now.getMonth(), now.getDate());
\t\t\tcutoff.setDate(cutoff.getDate() - 29);
\t\t\tconst cutoffDate = formatLocalDate(cutoff);
\t\t\tfor (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
\t\t\t\tconst match = /^openclaw-(\\d{4}-\\d{2}-\\d{2})(?:\\.\\d+)?\\.log$/.exec(entry.name);
\t\t\t\tif (!entry.isFile() || !match) continue;
\t\t\t\tconst parsed = new Date(match[1] + "T00:00:00");
\t\t\t\tif (Number.isNaN(parsed.getTime()) || formatLocalDate(parsed) !== match[1]) continue;
\t\t\t\tif (match[1] < cutoffDate) fs.rmSync(path.join(dir, entry.name), { force: true });
\t\t\t}
\t\t} catch {}
\t\treturn;
\t}
\ttry {`;
  if(!source.includes(original))throw Error('OpenClaw logger layout changed: '+file);
  source=source.replace(original,replacement);
  }
  // Native logging already rotates five volumes. Bound managed volumes only;
  // user-selected smaller limits and non-A100 destinations remain unchanged.
  if(!source.includes('A100_MANAGED_LOG_FILE_CAP')) {
    const before='if (currentFileBytes > 0 && nextBytes > settings.maxFileBytes) {';
    const after=`// A100_MANAGED_LOG_FILE_CAP
            const a100MaxFileBytes=process.env.A100_OPENCLAW_LOG_DIR && path.resolve(path.dirname(activeFile))===path.resolve(process.env.A100_OPENCLAW_LOG_DIR)
              ? Math.min(settings.maxFileBytes,16*1024*1024) : settings.maxFileBytes;
            if (currentFileBytes > 0 && nextBytes > a100MaxFileBytes) {`;
    if(source.split(before).length!==2)throw Error('OpenClaw size rotation layout changed: '+file);
    source=source.replace(before,after);
  }
  // Release files may be hard-linked to the dependency cache. Replace this
  // inode rather than patching the cache or another running release in place.
  const temporary=file+'.a100-log-'+process.pid;
  try {
    fs.writeFileSync(temporary,source,{mode:fs.statSync(file).mode});
    fs.renameSync(temporary,file);
  } finally {
    fs.rmSync(temporary,{force:true});
  }
}
if(matched!==1)throw Error('Expected exactly one OpenClaw rolling logger; found '+matched);
NODE
