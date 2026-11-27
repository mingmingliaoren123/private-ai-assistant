# A100-Private AI Assistant

A100 is a local OpenClaw configuration and status panel. It does not create or
operate its own agents, business database, knowledge index, or agent routing.

Retained modules call the bundled OpenClaw 2026.6.8 runtime:

- Model settings and real provider verification
- Channel binding
- Skill installation
- Memory plugin management
- SMTP preconfiguration
- OpenClaw state backup
- Runtime health and upgrade status

Run the release launcher from the deployed directory:

```bash
./scripts/sta100.sh start
```

The release includes OpenClaw and does not require a system-wide installation.
