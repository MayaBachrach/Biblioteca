# Biblioteca
An offline EPUB reader (installable web app) with tap-a-word translation and downloadable language packs (Hebrew <-> English).

- Add `.epub` files from your device; books and packs are stored on-device (IndexedDB).
- Static site: serve this folder from any web host. Rebuild packs with `node tools/build-packs.mjs he`.

Dictionary data: Wiktionary (CC BY-SA 3.0 / GFDL), extracted by Wiktextract and Vuizur's Wiktionary-Dictionaries.
