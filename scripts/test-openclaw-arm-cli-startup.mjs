import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'a100-arm-cli-startup-'));
try {
  const packageRoot = path.join(temp, 'openclaw');
  const dist = path.join(packageRoot, 'dist');
  fs.mkdirSync(dist, {recursive: true});
  fs.writeFileSync(path.join(packageRoot, 'package.json'), JSON.stringify({name: 'openclaw', version: '2026.6.8'}));
  const guardPath = path.join(dist, 'config-guard-test.js');
  fs.writeFileSync(guardPath, `function fileOrDirExists(pathname) { return true; }
function hasBundledChannelLegacyStateMigrationInputs() { return false; }
function hasLegacyExecApprovalsMigrationInput() { return false; }
function hasLegacyStateMigrationInputs() {
\tconst stateDir = "/state";
\treturn [
\t\tpath.join(stateDir, "agent"),
\t\tpath.join(stateDir, "agents"),
\t\tpath.join(stateDir, "sessions")
\t].some(fileOrDirExists) || hasBundledChannelLegacyStateMigrationInputs() || hasLegacyExecApprovalsMigrationInput();
}
function shouldRunStateMigrationOnlyWithLegacyInputs(commandPath) {
\tconst commandName = commandPath[0];
\tconst subcommandName = commandPath[1];
\treturn commandName === "agent" || commandName === "status" || commandName === "tasks" && (subcommandName === void 0 || ALLOWED_INVALID_TASK_SUBCOMMANDS.has(subcommandName));
}
\tif (!preflightSnapshot && !didRunDoctorConfigFlow && shouldConsiderStateMigration && requiresLegacyStateInput && snapshot.valid && snapshotHasConfiguredSessionStore(snapshot)) {
  runDoctorConfigPreflight();
}
`);

  execFileSync('bash', [path.join(root, 'scripts/patch-openclaw-arm-cli-startup.sh'), packageRoot], {stdio: 'inherit'});
  const once = fs.readFileSync(guardPath, 'utf8');
  assert.match(once, /commandName === "agents" && subcommandName === "list"/);
  assert.match(once, /requiresLegacyStateInput && !\(commandPath\[0\] === "agents" && commandPath\[1\] === "list"\)/);
  assert.doesNotMatch(once, /path\.join\(stateDir, "agents"\)/);
  assert.match(once, /path\.join\(stateDir, "agent"\)/);

  execFileSync('bash', [path.join(root, 'scripts/patch-openclaw-arm-cli-startup.sh'), packageRoot], {stdio: 'inherit'});
  assert.equal(fs.readFileSync(guardPath, 'utf8'), once, 'patch should be idempotent');

  const runOptions={stdio:['pipe','pipe','pipe'],timeout:5000,input:''};
  const patch=[path.join(root,'scripts/patch-openclaw-arm-cli-startup.sh'),packageRoot];
  fs.writeFileSync(guardPath,once+'\nconst invalid = ;');
  assert.throws(()=>execFileSync('bash',patch,runOptions),'invalid syntax must fail, even with closed stdin');
  fs.writeFileSync(guardPath,once);
  fs.copyFileSync(guardPath,path.join(dist,'config-guard-duplicate.js'));
  assert.throws(()=>execFileSync('bash',patch,runOptions),'ambiguous guard must fail');
  fs.unlinkSync(path.join(dist,'config-guard-duplicate.js'));
  fs.unlinkSync(guardPath);
  assert.throws(()=>execFileSync('bash',patch,runOptions),'missing guard must fail');

  const unsupportedRoot = path.join(temp, 'unsupported');
  fs.mkdirSync(path.join(unsupportedRoot, 'dist'), {recursive: true});
  fs.writeFileSync(path.join(unsupportedRoot, 'package.json'), JSON.stringify({name: 'openclaw', version: '2027.1.0'}));
  assert.throws(() => execFileSync('bash', [path.join(root, 'scripts/patch-openclaw-arm-cli-startup.sh'), unsupportedRoot], {stdio: 'pipe'}));
} finally {
  fs.rmSync(temp, {recursive: true, force: true});
}
