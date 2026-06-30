# Private PDF

**Merge, split and rotate PDF files without uploading them anywhere.**
Everything runs 100% in your browser — your documents never leave your device.

🔗 **Live app:** https://abdelrahman-ahmed-cs.github.io/private-pdf/

---

## Why this exists

Every day, millions of people search for "merge PDF" or "compress PDF" and end
up dropping **contracts, passports, bank statements and medical records** onto
random websites — with no idea where those files go or how long they're kept.

Private PDF solves that. It does the same everyday PDF jobs, but the files are
**opened and edited entirely inside your browser**. Nothing is uploaded, so
there's nothing to leak, sell, or log. You can even disconnect from the internet
after the page loads and every tool still works.

## What it does

| Tool | What it does |
|------|--------------|
| **Merge** | Combine many PDFs into one. Drag the files to set the order. |
| **Split** | Extract specific pages (e.g. `1-3, 5`), or break a PDF into single pages bundled as a `.zip`. |
| **Rotate** | Fix pages that were scanned sideways or upside down — all pages or a chosen range. |

- ✅ No upload, no server, no tracking
- ✅ No sign-up, no watermark, no file-size limit
- ✅ Free and open source (MIT)
- ✅ Works offline

## How it works

It's a single static page — plain HTML, CSS and JavaScript. The actual PDF
editing is done by two well-known open-source libraries that run in the browser:

- [**pdf-lib**](https://github.com/Hopding/pdf-lib) — reads and writes PDF files
- [**JSZip**](https://github.com/Stuk/jszip) — bundles split pages into a `.zip`

Because there is no backend, it can be hosted for free on GitHub Pages and costs
nothing to run.

## Run it yourself

No build step. Clone and open it with any static file server:

```bash
git clone https://github.com/Abdelrahman-ahmed-cs/private-pdf.git
cd private-pdf
python -m http.server 8000      # then open http://localhost:8000
```

> Opening `index.html` directly from the file system works too, but a tiny local
> server avoids browser security restrictions on some setups.

## Contributing

Issues and pull requests are welcome — ideas include page-thumbnail reordering,
a compress tool, and add/remove-watermark. Keep everything client-side: **no
file should ever be uploaded.**

## License

[MIT](LICENSE) © Abdelrahman Ahmed
