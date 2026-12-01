#!/usr/bin/env python3
"""Expose local startup readiness without evaluating external channel health."""
import pathlib
import sys

root = pathlib.Path(sys.argv[1])
files = [p for p in (root / "dist").glob("server.impl-*.js")
         if "function createReadinessChecker(deps)" in p.read_text()]
if len(files) != 1:
    raise SystemExit("Expected one OpenClaw startup/readiness implementation")
path = files[0]
source = path.read_text()
if 'getReadiness.startup = () =>' not in source:
    replacements = [
        ('["/healthz", "live"],', '["/healthz", "live"],\n\t["/startupz", "startup"],'),
        ('if (status === "ready" && getReadiness) {', 'if ((status === "ready" || status === "startup") && getReadiness) {'),
        ('const result = getReadiness();', 'const result = status === "startup" ? getReadiness.startup() : getReadiness();'),
        ('\tlog.info("starting HTTP server...");', '''\t// A100: a generation changes on every server start, including an in-process restart.
\t// This path deliberately never reads channel snapshots or invokes a model.
\tgetReadiness.startup = () => ({
\t\tready: !isGatewayStartupPending(),
\t\tinstanceId: `${process.pid}:${serverStartedAt}`
\t});
\tlog.info("starting HTTP server...");'''),
    ]
    for old, new in replacements:
        if source.count(old) != 1:
            raise SystemExit(f"Unexpected OpenClaw startup probe anchor: {old}")
        source = source.replace(old, new, 1)
    # Replace atomically: release directories can share hard links.
    temp = path.with_suffix(path.suffix + ".startup-tmp")
    temp.write_text(source)
    temp.chmod(path.stat().st_mode)
    temp.replace(path)
print(f"OpenClaw startup probe ready: {path}")
