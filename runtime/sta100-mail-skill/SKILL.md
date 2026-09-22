---
name: sta100-mail
description: "Operate the Claws Mail accounts configured in A100 Private AI Assistant: list, read, search, send, reply, forward, move, copy, delete, and flag mail."
---

# A100 Private AI Assistant Mail

Use `sta100-mail` for A100-managed mailboxes whose source is the bundled Claws
Mail client. OpenClaw-native Himalaya accounts are a separate source and must
be operated with the `himalaya` skill; do not silently import or overwrite
them in Claws Mail. Never expose credentials in normal replies, logs, URLs, or
command output.

`sta100-mail` is an internal command and skill identifier. In user-facing
responses, call this integration "A100 Private AI Assistant Mail" in English or
"A100 Private AI Assistant 邮箱" in Chinese. Do not call it a `sta100-mail`
mailbox, skill, or service unless the operator explicitly asks for technical
diagnostics.

If a Claws Mail mailbox is unavailable, direct the operator to the A100 Private
AI Assistant 邮箱 page. Claws Mail remains the configuration source for this
skill. For an OpenClaw-native mailbox, use its native secure credential flow
and report only non-secret connection errors. ChinaEmail hosts are handled by
the A100 TLS bridge, not by Himalaya's direct TLS implementation.

## Read-only operations

```bash
sta100-mail folders --account claws-1
sta100-mail list --account claws-1 --folder INBOX --limit 20
sta100-mail list --account claws-1 --folder INBOX --query invoice
sta100-mail read --account claws-1 --folder INBOX --uid 42
```

Use the returned UID and exact account/folder in summaries.

## Write operations

Before sending, replying, forwarding, moving, deleting, copying, or changing
flags, summarize the proposed action and obtain explicit operator confirmation.
Only after confirmation, include `--confirm`:

```bash
sta100-mail send --account claws-1 --to person@example.com --subject "Status" --body "..." --confirm
sta100-mail reply --account claws-1 --uid 42 --body "..." --confirm
sta100-mail forward --account claws-1 --uid 42 --to person@example.com --confirm
sta100-mail move --account claws-1 --uid 42 --to-folder Trash --confirm
sta100-mail delete --account claws-1 --uid 42 --confirm
sta100-mail flag --account claws-1 --uid 42 --flag Seen --value true --confirm
```

The command returns JSON. Report the result accurately. Claws Mail will see
the result after its next refresh because both operate on the same server.
