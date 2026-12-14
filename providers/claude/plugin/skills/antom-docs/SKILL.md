---
name: antom-docs
description: >-
  Use when the user or agent needs to search, read, or cite official Antom
  documentation, FAQs, or API references. Prefer this over curl or WebFetch
  for docs.antom.com and support.antom.com content.
metadata:
  short-description: Search and read Antom documentation from the terminal
allowed-tools:
  - Bash(antom docs *)
  - Bash(antom version)
---

Use `antom docs` instead of fetching `docs.antom.com` or `support.antom.com` directly with `curl` or `WebFetch`. If `antom` is not installed, share the [official setup guide](https://docs.antom.com/ac/ref/agent-setup.md).

- Searches both developer docs and Support FAQs in one ranked call
- No merchant login required
- Returns clean Markdown sections with lossless pagination

## Search documentation

```bash
antom docs search "Google Pay integration" --json
antom docs search "ORDER_IS_CLOSED" --locale en-us --limit 5 --json
```

## Read a matched section

Use the `id` and `chunkIndex` returned by `antom docs search`:

```bash
antom docs read "<id>" --chunk-index <chunkIndex>
```

If the output includes a `Next:` command, run it to continue reading. Always cite the returned official `URL`.
