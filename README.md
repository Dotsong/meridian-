# MeridianDesk

Local-first project management, intake forms and a Chinese medicine reference
for acupuncturists and herbalists. Runs entirely on your own Windows computer -
no cloud, no accounts.

**Features**

- **Intake inbox** - patient, client-request and practice-idea forms (also on a
  tablet over your local network); one click turns an intake into a project.
- **Projects** - patient cases, client projects and practice projects on a
  kanban board, with tasks and a treatment / log timeline.
- **Treatment records** - tongue, pulse, diagnosis, points, herbs and techniques,
  with a live safety check against intake flags (pregnancy, blood thinners).
- **Chinese medicine library** - all 361 channel points plus 28 extra points,
  263 herbs, 134 classical formulas and 72 patterns, cross-linked and editable.
- **Diagnosis assistant** - body map, symptoms, tongue and pulse -> ranked
  patterns with suggested points, formulas and herbs.
- **Dashboard** - animated organ clock, weekly treatments chart, project status.
- Light / dark theme, animations (respecting reduced-motion), daily backups.

## Run

Requires Python 3.10+ (standard library only).

```
python server.py          # opens http://127.0.0.1:8765
python server.py --lan    # also serve the intake form to devices on your network
```

On Windows, double-click `Start MeridianDesk.bat`.
To build a standalone `MeridianDesk.exe`, double-click `Build MeridianDesk exe.bat`.

Data is stored in `data/meridiandesk.db` (git-ignored). See `README.txt` for the
full user guide.

## Disclaimer

The Chinese medicine library is reference material for trained practitioners.
Verify point locations, dosages, contraindications, drug-herb interactions and
the legal status of herbs against authoritative sources before clinical use.
The diagnosis assistant is decision support only.

Fonts: Fraunces and Manrope, SIL Open Font License (see `static/fonts`).
