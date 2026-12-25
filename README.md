# Rounds

NEET PG revision site: flash notes, spaced-repetition flashcards, flowcharts and mind maps, all generated from one plain-text note format. Static files, no build step, works offline after the first visit.

The starter notes were written with AI help and have not been reviewed by a doctor. Check them against standard textbooks. Not for treating patients.

## Adding or fixing built-in topics

Edit the files in `content/`. Each topic looks like this:

```
# Topic title
subject: Medicine
## Section
- Clue: ==answer hidden on the flashcard==
flow: Flowchart title
Question?
  Yes -> Step
  No -> Other step
check: Anything that changes between guideline editions
```

A saved copy on the reader's device refreshes on its own when they are online.

## Running locally

Serve the folder with any static server, for example `python3 -m http.server`, and open the address it prints.

## Hosting

GitHub Pages, deployed from the `main` branch, root folder.
