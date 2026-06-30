/* Private PDF — all logic runs in the browser. No network calls, ever.
   Libraries: pdf-lib (edit PDFs) and JSZip (bundle multiple files). */

(function () {
  "use strict";

  const { PDFDocument, degrees } = PDFLib;

  /* ---------------- helpers ---------------- */

  function $(sel, root = document) { return root.querySelector(sel); }

  function readFile(file) {
    return new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(new Uint8Array(r.result));
      r.onerror = () => reject(new Error("Could not read " + file.name));
      r.readAsArrayBuffer(file);
    });
  }

  function download(bytes, filename, type = "application/pdf") {
    const blob = new Blob([bytes], { type });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }

  function setStatus(el, message, kind) {
    el.textContent = message;
    el.className = "status" + (kind ? " " + kind : "");
  }

  /**
   * Parse a page-range string like "1-3, 5, 8-10" into zero-based page indices.
   * Pages are 1-based for the user. Throws on anything invalid.
   */
  function parseRanges(text, pageCount) {
    const indices = [];
    const parts = text.split(",").map((p) => p.trim()).filter(Boolean);
    for (const part of parts) {
      const m = part.match(/^(\d+)(?:\s*-\s*(\d+))?$/);
      if (!m) throw new Error('Could not understand "' + part + '". Use formats like 1-3, 5.');
      const start = parseInt(m[1], 10);
      const end = m[2] ? parseInt(m[2], 10) : start;
      if (start < 1 || end > pageCount || start > end) {
        throw new Error("Page " + part + " is out of range (this PDF has " + pageCount + " pages).");
      }
      for (let p = start; p <= end; p++) indices.push(p - 1);
    }
    return indices;
  }

  /* ---------------- tabs ---------------- */

  document.querySelectorAll(".tab").forEach((tab) => {
    tab.addEventListener("click", () => {
      document.querySelectorAll(".tab").forEach((t) => t.classList.remove("is-active"));
      document.querySelectorAll(".panel").forEach((p) => p.classList.remove("is-active"));
      tab.classList.add("is-active");
      $("#panel-" + tab.dataset.tab).classList.add("is-active");
    });
  });

  /* Wire a dropzone <label> so dragging files highlights it. */
  function wireDropzone(zone, input, onFiles) {
    ["dragover", "dragenter"].forEach((evt) =>
      zone.addEventListener(evt, (e) => { e.preventDefault(); zone.classList.add("is-drag"); })
    );
    ["dragleave", "drop"].forEach((evt) =>
      zone.addEventListener(evt, () => zone.classList.remove("is-drag"))
    );
    zone.addEventListener("drop", (e) => {
      e.preventDefault();
      const files = [...e.dataTransfer.files].filter((f) => f.type === "application/pdf");
      if (files.length) onFiles(files);
    });
    input.addEventListener("change", () => {
      if (input.files.length) onFiles([...input.files]);
      input.value = "";
    });
  }

  /* ================= MERGE ================= */
  (function merge() {
    const list = $("#merge-list");
    const goBtn = $("#merge-go");
    const clearBtn = $("#merge-clear");
    const status = $("#merge-status");
    let files = []; // { file, pages }

    function render() {
      list.innerHTML = "";
      files.forEach((entry, i) => {
        const li = document.createElement("li");
        li.className = "file-item";
        li.draggable = true;
        li.dataset.index = i;
        li.innerHTML =
          '<span class="file-grip">⋮⋮</span>' +
          '<span class="file-name"></span>' +
          '<span class="file-pages">' + entry.pages + ' pages</span>' +
          '<button class="file-remove" title="Remove">×</button>';
        li.querySelector(".file-name").textContent = entry.file.name;
        li.querySelector(".file-remove").addEventListener("click", () => {
          files.splice(i, 1); render(); update();
        });
        wireDrag(li);
        list.appendChild(li);
      });
    }

    let dragFrom = null;
    function wireDrag(li) {
      li.addEventListener("dragstart", () => { dragFrom = +li.dataset.index; li.classList.add("dragging"); });
      li.addEventListener("dragend", () => li.classList.remove("dragging"));
      li.addEventListener("dragover", (e) => e.preventDefault());
      li.addEventListener("drop", (e) => {
        e.preventDefault();
        const to = +li.dataset.index;
        if (dragFrom === null || dragFrom === to) return;
        const [moved] = files.splice(dragFrom, 1);
        files.splice(to, 0, moved);
        dragFrom = null;
        render();
      });
    }

    function update() {
      goBtn.disabled = files.length < 1;
      clearBtn.hidden = files.length === 0;
      if (files.length) setStatus(status, files.length + " file(s) ready.", "");
      else setStatus(status, "", "");
    }

    async function addFiles(fileList) {
      for (const file of fileList) {
        try {
          const bytes = await readFile(file);
          const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
          files.push({ file, pages: doc.getPageCount() });
        } catch (err) {
          setStatus(status, "Skipped " + file.name + " (not a readable PDF).", "err");
        }
      }
      render(); update();
    }

    wireDropzone($("#merge-drop"), $("#merge-input"), addFiles);

    clearBtn.addEventListener("click", () => { files = []; render(); update(); });

    goBtn.addEventListener("click", async () => {
      try {
        goBtn.disabled = true;
        setStatus(status, "Merging…", "work");
        const out = await PDFDocument.create();
        for (const entry of files) {
          const bytes = await readFile(entry.file);
          const src = await PDFDocument.load(bytes, { ignoreEncryption: true });
          const copied = await out.copyPages(src, src.getPageIndices());
          copied.forEach((p) => out.addPage(p));
        }
        download(await out.save(), "merged.pdf");
        setStatus(status, "Done — your merged PDF is downloading.", "ok");
      } catch (err) {
        setStatus(status, "Something went wrong: " + err.message, "err");
      } finally {
        goBtn.disabled = files.length < 1;
      }
    });
  })();

  /* ================= SPLIT ================= */
  (function split() {
    const options = $("#split-options");
    const meta = $("#split-meta");
    const rangeInput = $("#split-range");
    const goBtn = $("#split-go");
    const clearBtn = $("#split-clear");
    const status = $("#split-status");
    let current = null; // { file, pages }

    async function load(fileList) {
      const file = fileList[0];
      try {
        const bytes = await readFile(file);
        const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
        current = { file, pages: doc.getPageCount() };
        meta.textContent = file.name + " · " + current.pages + " pages";
        options.hidden = false;
        goBtn.disabled = false;
        clearBtn.hidden = false;
        setStatus(status, "", "");
      } catch (err) {
        setStatus(status, "Could not open that PDF.", "err");
      }
    }

    wireDropzone($("#split-drop"), $("#split-input"), load);

    clearBtn.addEventListener("click", () => {
      current = null; options.hidden = true; goBtn.disabled = true;
      clearBtn.hidden = true; rangeInput.value = ""; setStatus(status, "", "");
    });

    goBtn.addEventListener("click", async () => {
      if (!current) return;
      try {
        goBtn.disabled = true;
        const bytes = await readFile(current.file);
        const src = await PDFDocument.load(bytes, { ignoreEncryption: true });
        const baseName = current.file.name.replace(/\.pdf$/i, "");
        const text = rangeInput.value.trim();

        if (text) {
          setStatus(status, "Extracting pages…", "work");
          const indices = parseRanges(text, current.pages);
          const out = await PDFDocument.create();
          const copied = await out.copyPages(src, indices);
          copied.forEach((p) => out.addPage(p));
          download(await out.save(), baseName + "_pages.pdf");
          setStatus(status, "Done — extracted " + indices.length + " page(s).", "ok");
        } else {
          setStatus(status, "Splitting every page…", "work");
          const zip = new JSZip();
          for (let i = 0; i < current.pages; i++) {
            const out = await PDFDocument.create();
            const [page] = await out.copyPages(src, [i]);
            out.addPage(page);
            const num = String(i + 1).padStart(3, "0");
            zip.file(baseName + "_page-" + num + ".pdf", await out.save());
          }
          const blob = await zip.generateAsync({ type: "uint8array" });
          download(blob, baseName + "_pages.zip", "application/zip");
          setStatus(status, "Done — " + current.pages + " pages zipped up.", "ok");
        }
      } catch (err) {
        setStatus(status, err.message, "err");
      } finally {
        goBtn.disabled = false;
      }
    });
  })();

  /* ================= ROTATE ================= */
  (function rotate() {
    const options = $("#rotate-options");
    const meta = $("#rotate-meta");
    const rangeInput = $("#rotate-range");
    const goBtn = $("#rotate-go");
    const clearBtn = $("#rotate-clear");
    const status = $("#rotate-status");
    let current = null;
    let angle = 90;

    document.querySelectorAll("#panel-rotate .seg").forEach((seg) => {
      seg.addEventListener("click", () => {
        document.querySelectorAll("#panel-rotate .seg").forEach((s) => s.classList.remove("is-active"));
        seg.classList.add("is-active");
        angle = parseInt(seg.dataset.angle, 10);
      });
    });

    async function load(fileList) {
      const file = fileList[0];
      try {
        const bytes = await readFile(file);
        const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
        current = { file, pages: doc.getPageCount() };
        meta.textContent = file.name + " · " + current.pages + " pages";
        options.hidden = false;
        goBtn.disabled = false;
        clearBtn.hidden = false;
        setStatus(status, "", "");
      } catch (err) {
        setStatus(status, "Could not open that PDF.", "err");
      }
    }

    wireDropzone($("#rotate-drop"), $("#rotate-input"), load);

    clearBtn.addEventListener("click", () => {
      current = null; options.hidden = true; goBtn.disabled = true;
      clearBtn.hidden = true; rangeInput.value = ""; setStatus(status, "", "");
    });

    goBtn.addEventListener("click", async () => {
      if (!current) return;
      try {
        goBtn.disabled = true;
        setStatus(status, "Rotating…", "work");
        const bytes = await readFile(current.file);
        const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
        const text = rangeInput.value.trim();
        const targets = text ? parseRanges(text, current.pages)
                             : doc.getPageIndices();
        targets.forEach((i) => {
          const page = doc.getPage(i);
          const currentAngle = page.getRotation().angle;
          page.setRotation(degrees((currentAngle + angle) % 360));
        });
        const baseName = current.file.name.replace(/\.pdf$/i, "");
        download(await doc.save(), baseName + "_rotated.pdf");
        setStatus(status, "Done — rotated " + targets.length + " page(s).", "ok");
      } catch (err) {
        setStatus(status, err.message, "err");
      } finally {
        goBtn.disabled = false;
      }
    });
  })();
})();
