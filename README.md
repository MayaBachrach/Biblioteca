# Biblioteca

**An EPUB reader that works offline and translates any word when you press and hold it.**

### 👉 [Open Biblioteca](https://mayabachrach.github.io/Biblioteca/)

Open the link on your phone, then *Share → Add to Home Screen* to install it like an app.

## How to use it

1. **Add a book.** Tap **+** and pick an `.epub` file from your device.
2. **Read.** Tap the sides of the page, or swipe, to turn it. Tap the middle to show or hide the menu.
3. **Translate.** Press and hold a word. The translation appears while you hold, and disappears when you let go.
4. **Get offline translation (once).** Tap the globe in the library and download English ⇄ Hebrew. After that it works with no internet.

In the reader, the **⋯** button opens contents, text size and light/dark.

## Good to know

- Your books and language packs stay on your device. Nothing is uploaded.
- Works offline after the first visit.
- Languages: English and Hebrew.

## For developers

A static site with no build step: serve the folder from any web host.
Rebuild the language packs with `node tools/build-packs.mjs he`.

Dictionary data: Wiktionary (CC BY-SA 3.0 / GFDL), extracted by Wiktextract and Vuizur's Wiktionary-Dictionaries; the MUSE English–Hebrew dictionary (Conneau et al., 2018, CC BY-NC 4.0); and a hand-written core list in `tools/core-en-he.tsv`.
