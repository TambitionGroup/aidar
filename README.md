# Aidar

**A personal super assistant with a private, evidence-linked knowledge base.** Begin in Dot (Elephant), Duet (Tiger) or the search-first PWA. Continue a case across clients, trace the original and carry verified decisions forward through the Daily Log.

## Current design package · RC6

This repository contains public specifications and synthetic examples. Application delivery and live integration tests are pending. RC6 supersedes the earlier hosting and indexing instructions in the archived RC5 package.

| Document | Source | Download |
| --- | --- | --- |
| Business requirements RC6 | [Markdown](docs/rc6/Aidar-Business-Requirements-v1.0-RC6.md) | [PDF](docs/rc6/Aidar-Business-Requirements-v1.0-RC6.pdf) |
| Technical architecture RC4 | [Markdown](docs/rc6/Aidar-Technical-Architecture-v1.0-RC4.md) | [PDF](docs/rc6/Aidar-Technical-Architecture-v1.0-RC4.pdf) |
| One-time migration RC3 | [Markdown](docs/rc6/Aidar-One-Time-Migration-Plan-v1.0-RC3.md) | [PDF](docs/rc6/Aidar-One-Time-Migration-Plan-v1.0-RC3.pdf) |

[Claude start guide](docs/rc6/Aidar-Claude-Start-Here-v1.0-RC6.md) · [62 acceptance scenarios](docs/rc6/Aidar-Acceptance-Register-v1.0-RC6.csv) · [Complete handoff ZIP](docs/Aidar-Public-Handoff-RC6.zip) · [Checksums](docs/rc6/SHA256SUMS.txt)

## Design commitments

- Cloudflare Workers, Static Assets and Cron Triggers with Neon PostgreSQL. No paid infrastructure fallback. Validate capacity, privacy and recovery before launch.
- Multiple OneDrive and Google Drive accounts. Enable knowledge indexing explicitly per account and folder. Keep Personal Vault, private folders and designated photo sync trees outside traversal.
- Search, evidence maps and direct provider links. Originals stay with their providers. Daily Log supports correction, recall and forgetting.
- Full replacement of PAA V3.4 R10 and OPH V5.0. External operators retain mailbox and calendar duties. No personal records, production settings, credentials or execution evidence belong here.
