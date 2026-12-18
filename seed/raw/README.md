# Raw export

`agents.csv` and `time_off.csv` are the engineer and time-off tables from the take-home brief, copied exactly as given, mistakes included. They stand in for a raw export from another system.

Never edit these files (see `CLAUDE.md`). The importer (#19) validates them, fixes the known issues D1-D10 listed in `docs/decision-log.md`, and reports every change in `docs/import-report.md`.

Transcription notes: multi-value cells (severities, skills) are quoted and comma-separated as printed in the brief. Line breaks that the PDF layout added inside cells are not part of the data.
