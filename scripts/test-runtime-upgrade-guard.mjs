import {test} from 'node:test';
import assert from 'node:assert/strict';
import guard from './openclaw-runtime/runtime-upgrade-guard.cjs';
const blocks=guard.a100BlocksRuntimeUpgradeCommand;
test('read-only diagnostics and quoted upgrade words are not runtime upgrades',()=>{
 for(const command of [
  'ls /opt/a100-private-ai-assistant/.upgrade/state/',
  'cat /opt/a100-private-ai-assistant/.upgrade/state/channel-tasks/tasks.json',
  'find /opt/a100-private-ai-assistant/.upgrade/state -type f',
  'stat /opt/a100-private-ai-assistant/.upgrade/state/channel-tasks/tasks.json',
  'head -n 20 /opt/a100-private-ai-assistant/.upgrade/state/channel-tasks/tasks.json',
  'sudo cat "/opt/a100-private-ai-assistant/.upgrade/state/channel-tasks/tasks.json" | head -c 4000',
  'env LANG=C timeout 5s ls /opt/a100-private-ai-assistant/.upgrade/state',
  'sh -c "stat /opt/a100-private-ai-assistant/.upgrade/state"',
  'echo "openclaw update"', "printf '%s' 'a100 upgrade'", 'command -v openclaw',
  'ls /opt/a100-private-ai-assistant/.upgrade/state 2>/dev/null',
  'openclaw --version', 'openclaw channels status',
 ])assert.equal(blocks(command),false,command);
});
test('actual upgrades stay blocked through command wrappers and compound execution',()=>{
 for(const command of [
  'openclaw update', '/opt/a100-private-ai-assistant/openclaw/bin/openclaw update',
  'openclaw update>/tmp/log', '2>/tmp/log openclaw update',
  'openclaw 2>&1 update', 'openclaw update &>/tmp/log',
  'sudo -u User -- openclaw --profile a100 update',
  'env LANG=C timeout --signal TERM 60s openclaw update',
  'command openclaw update', 'nice -n 5 nohup openclaw update',
  'env -S "openclaw update"', 'sh -c "openclaw update"',
  'node --no-warnings /opt/a100-private-ai-assistant/openclaw/openclaw.mjs update',
  'ls /tmp; openclaw update', 'ls /tmp\nopenclaw update',
  '# read-only check\nopenclaw update', '(openclaw update)',
  'echo $(openclaw update)', 'echo `openclaw update`',
  'find /tmp -exec openclaw update \\;', 'printf x | xargs -I{} openclaw update',
  'a100-upgrade-helper apply', 'sudo a100-upgrade-authorize',
  'apt-get install openclaw', 'npm install -g openclaw', 'sudo apt upgrade',
  'rm /opt/a100-private-ai-assistant/.upgrade/state/file',
  'echo test > /opt/a100-private-ai-assistant/.upgrade/state/file',
 ])assert.equal(blocks(command),true,command);
});
