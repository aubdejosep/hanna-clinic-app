// Browser-side VetAssist ZIP / PDF reader (lazy-loaded only when someone opens Import PDF / ZIP on a pet's page).
// Mirrors tools/medical-records-download/records.mjs for text parsing and extracts embedded clinical photos
// directly from the PDF's "Image N of M" pages into compressed JPEG blobs ready for upload.
import { unzipSync } from 'fflate'
import { GlobalWorkerOptions, OPS, getDocument } from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'

GlobalWorkerOptions.workerSrc = workerUrl

function lines(items) {
  const rows = []
  for (const it of [...items].sort((a, b) => b.y - a.y || a.x - b.x)) {
    const row = rows.find((r) => Math.abs(r.y - it.y) < 2)
    if (row) row.items.push(it)
    else rows.push({ y: it.y, items: [it] })
  }
  return rows.map((r) => {
    r.items.sort((a, b) => a.x - b.x)
    let text = ''
    let end = null
    for (const it of r.items) {
      if (end !== null && it.x - end > 1) text += ' '
      text += it.s
      end = it.x + it.w
    }
    return { y: r.y, x: r.items[0].x, size: Math.max(...r.items.map((i) => i.size)), text: text.replace(/\s+/g, ' ').trim() }
  })
}

const body = (items) => items.filter((it) => it.y > 45 && it.y < 755)

function boxes(items) {
  const labels = items.filter((it) => it.size <= 8.5 && /^[A-Z][A-Z /]+$/.test(it.s.trim()) && it.y > 380)
  const out = {}
  for (const l of labels) {
    const right = Math.min(...labels.filter((o) => Math.abs(o.y - l.y) < 2 && o.x > l.x + 5).map((o) => o.x), Infinity)
    const below = labels.filter((o) => o.x >= l.x - 2 && o.x < right && o.y < l.y - 2).map((o) => o.y)
    const floor = below.length ? Math.max(...below) : l.y - 40
    const vals = items.filter((it) => it.size >= 9.5 && it.size <= 10.5 && it.x >= l.x - 2 && it.x < right && it.y < l.y - 2 && it.y > floor + 2)
    out[l.s.trim()] = lines(vals).map((v) => v.text).join(' ').trim()
  }
  return out
}

const KNOWN = ['RECORD TYPE', 'TITLE', 'DESCRIPTION', 'ITEMS', 'IMAGES']

function readEntries(pages) {
  const entries = []
  let entry = null
  let section = null
  for (let p = 1; p < pages.length; p++) {
    const ls = lines(body(pages[p]))
    const img = ls.find((l) => /^Image \d+ of \d+$/.test(l.text))
    if (img) { if (entry) entry.imagePages.push(p + 1); continue }
    for (const l of ls) {
      if (l.text === 'Medical Record' && l.size >= 11) continue
      if (KNOWN.includes(l.text) && l.size <= 8.5) {
        section = l.text
        if (section === 'RECORD TYPE') {
          entry = { type: '', title: '', description: [], items: [], imageCount: 0, imagePages: [], other: [], page: p + 1 }
          entries.push(entry)
        }
        continue
      }
      if (!entry) continue
      if (l.size <= 8.5 && /^[A-Z][A-Z /&()-]{3,40}$/.test(l.text) && section !== 'DESCRIPTION' && section !== 'ITEMS') {
        section = l.text
        continue
      }
      if (section === 'RECORD TYPE') entry.type += (entry.type ? ' ' : '') + l.text
      else if (section === 'TITLE') entry.title += (entry.title ? ' ' : '') + l.text
      else if (section === 'DESCRIPTION') entry.description.push(l.text)
      else if (section === 'ITEMS') {
        const m = l.text.match(/^\[(\w+)\]\s+(.*?)(?:\s+\((.*)\))?\s+(\d+(?:\.\d+)?)x$/)
        if (m) entry.items.push({ kind: m[1].toLowerCase(), name: m[2].trim(), detail: (m[3] || '').trim() || null, qty: Number(m[4]) })
        else if (/^Notes?:/i.test(l.text) && entry.items.length) entry.items[entry.items.length - 1].notes = l.text.replace(/^Notes?:\s*/i, '')
        else entry.other.push({ section, text: l.text })
      } else if (section === 'IMAGES') {
        const m = l.text.match(/contains (\d+) image/)
        if (m) entry.imageCount = Number(m[1])
      } else entry.other.push({ section, text: l.text })
    }
  }
  return entries.map((e) => ({ ...e, description: e.description.join('\n'), other: e.other.length ? e.other : undefined }))
}

function imgObjToCanvas(obj) {
  if (!obj) return null
  const w = obj.width
  const h = obj.height
  if (!w || !h || (w < 220 && h < 220)) return null // skip tiny clinic header logos
  const scale = Math.min(1, 1600 / Math.max(w, h))
  const cw = Math.round(w * scale)
  const ch = Math.round(h * scale)
  const canvas = document.createElement('canvas')
  canvas.width = cw
  canvas.height = ch
  const ctx = canvas.getContext('2d')
  if (obj.bitmap) {
    ctx.drawImage(obj.bitmap, 0, 0, cw, ch)
    return canvas
  }
  if (obj.data) {
    const src = document.createElement('canvas')
    src.width = w
    src.height = h
    const sctx = src.getContext('2d')
    const id = sctx.createImageData(w, h)
    const dst = id.data
    const d = obj.data
    if (d.length === w * h * 4) dst.set(d)
    else if (d.length === w * h * 3) {
      for (let s = 0, t = 0; s < d.length; s += 3, t += 4) { dst[t] = d[s]; dst[t + 1] = d[s + 1]; dst[t + 2] = d[s + 2]; dst[t + 3] = 255 }
    } else if (d.length === w * h) {
      for (let s = 0, t = 0; s < d.length; s++, t += 4) { dst[t] = d[s]; dst[t + 1] = d[s]; dst[t + 2] = d[s]; dst[t + 3] = 255 }
    } else return null
    sctx.putImageData(id, 0, 0)
    ctx.drawImage(src, 0, 0, cw, ch)
    return canvas
  }
  return null
}

function canvasToJpeg(canvas) {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob ? { blob, width: canvas.width, height: canvas.height } : null), 'image/jpeg', 0.86)
  })
}

async function extractPhotosFromPage(page) {
  const ops = await page.getOperatorList()
  const names = []
  for (let i = 0; i < ops.fnArray.length; i++) {
    const fn = ops.fnArray[i]
    if (fn === OPS.paintImageXObject || fn === OPS.paintJpegXObject) {
      const name = ops.argsArray[i]?.[0]
      if (name && !names.includes(name)) names.push(name)
    }
  }
  const photos = []
  for (const name of names) {
    try {
      const obj = await new Promise((resolve) => {
        if (page.objs.has(name)) resolve(page.objs.get(name))
        else page.objs.get(name, resolve)
      })
      const canvas = imgObjToCanvas(obj)
      if (canvas) {
        const res = await canvasToJpeg(canvas)
        if (res) photos.push(res)
      }
    } catch { /* fall back below if none extracted */ }
  }
  if (photos.length) return photos
  // Fallback: render the page itself to canvas (cropped inside header/footer)
  const vp = page.getViewport({ scale: 1.5 })
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(vp.width)
  canvas.height = Math.round(vp.height)
  await page.render({ canvasContext: canvas.getContext('2d'), viewport: vp }).promise
  const res = await canvasToJpeg(canvas)
  return res ? [res] : []
}

async function parseSinglePdf(bytes, fileName, zipName) {
  const rawBytes = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)
  const doc = await getDocument({ data: rawBytes.slice(), verbosity: 0, isEvalSupported: false }).promise
  const pages = []
  for (let n = 1; n <= doc.numPages; n++) {
    const page = await doc.getPage(n)
    const tc = await page.getTextContent()
    pages.push(tc.items.filter((it) => it.str && it.str.trim()).map((it) => ({
      s: it.str, x: it.transform[4], y: it.transform[5], size: Math.round(Math.abs(it.transform[0]) * 10) / 10, w: it.width, font: it.fontName,
    })))
    page.cleanup()
  }
  await doc.destroy()
  const first = body(pages[0] || [])
  const b = boxes(first)
  const na = (v) => (!v || v === 'N/A' ? null : v)
  const entries = readEntries(pages)
  return {
    zip: zipName || fileName,
    file: fileName,
    kind: /appointment/i.test(fileName) ? 'appointment' : 'record',
    recordId: na(b['RECORD ID']),
    appointmentNo: na(b['APPOINTMENT NUMBER']),
    date: na(b['RECORD DATE'] || b['VISIT DATE']),
    pet: { name: na(b.NAME), species: na(b.SPECIES), breed: na(b.BREED), sex: na(b.GENDER), birthdate: na(b['DATE OF BIRTH']), age: na(b.AGE) },
    owner: { name: na(b['FULL NAME']), phone: na(b.PHONE), email: na(b.EMAIL)?.replace(/\s+/g, '') || null, address: na(b.ADDRESS) },
    pages: pages.length,
    entries,
    _bytes: rawBytes,
  }
}

// Extract photos for a specific list of 1-based page numbers from a parsed PDF.
export async function extractPdfPhotos(rawBytes, pageNumbers) {
  if (!rawBytes || !pageNumbers?.length) return []
  const doc = await getDocument({ data: rawBytes.slice(), verbosity: 0, isEvalSupported: false }).promise
  const out = []
  const seen = new Set()
  for (const p of pageNumbers) {
    if (seen.has(p) || p < 1 || p > doc.numPages) continue
    seen.add(p)
    const page = await doc.getPage(p)
    const imgs = await extractPhotosFromPage(page)
    out.push(...imgs)
    page.cleanup()
  }
  await doc.destroy()
  return out
}

// Reads one or more uploaded .zip or .pdf File objects -> { records, errors }
export async function parseVetAssistFiles(fileList) {
  const records = []
  const errors = []
  for (const file of [...fileList]) {
    const buf = new Uint8Array(await file.arrayBuffer())
    if (/\.zip$/i.test(file.name)) {
      let entries
      try { entries = unzipSync(buf) } catch { errors.push(`Couldn’t open ${file.name} (not a valid ZIP file).`); continue }
      const pdfNames = Object.keys(entries).filter((n) => !n.endsWith('/') && /\.pdf$/i.test(n) && !n.startsWith('__MACOSX/')).sort()
      if (!pdfNames.length) { errors.push(`${file.name} had no PDF files inside.`); continue }
      for (const name of pdfNames) {
        const short = name.split('/').pop()
        try { records.push(await parseSinglePdf(entries[name], short, file.name)) }
        catch (err) { errors.push(`${short}: ${err.message || 'could not be read'}`) }
      }
    } else if (/\.pdf$/i.test(file.name)) {
      try { records.push(await parseSinglePdf(buf, file.name, file.name)) }
      catch (err) { errors.push(`${file.name}: ${err.message || 'could not be read'}`) }
    } else {
      errors.push(`${file.name}: choose a VetAssist .zip or .pdf file.`)
    }
  }
  return { records, errors }
}
