// Generates a clean, print-ready A4 Veterinary Health Certificate PDF (matching vet-health-certificate.pdf)
// with clinic logo, owner/pet details, vaccinations/deworming/tick-flea tables, travel info,
// veterinarian credentials, drawn signature, and a generated Pet QR Code.
import QRCode from 'qrcode'

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
const val = (s) => (s && String(s).trim() ? esc(String(s).trim()) : 'N/A')

function longDate(iso) {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return 'N/A'
  return new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' })
}

function petAge(birthdate, refIso) {
  if (!birthdate || !/^\d{4}-\d{2}-\d{2}$/.test(birthdate)) return 'N/A'
  const b = new Date(`${birthdate}T12:00:00Z`)
  const ref = refIso && /^\d{4}-\d{2}-\d{2}$/.test(refIso) ? new Date(`${refIso}T12:00:00Z`) : new Date()
  let years = ref.getUTCFullYear() - b.getUTCFullYear()
  let months = ref.getUTCMonth() - b.getUTCMonth()
  if (ref.getUTCDate() < b.getUTCDate()) months -= 1
  if (months < 0) { years -= 1; months += 12 }
  if (years < 0) return 'N/A'
  const parts = []
  if (years > 0) parts.push(`${years} year${years === 1 ? '' : 's'}`)
  if (months > 0 || !parts.length) parts.push(`${months} month${months === 1 ? '' : 's'}`)
  return parts.join(', ')
}

function tableHtml(rows, emptyText, col1Label = 'Vaccine Name') {
  if (!rows || !rows.length) return `<p class="empty">${esc(emptyText)}</p>`
  return `
    <table>
      <thead><tr><th>${esc(col1Label)}</th><th>Date Given</th><th>Administered By</th></tr></thead>
      <tbody>
        ${rows.map((r) => `<tr><td>${val(r.name)}</td><td>${longDate(r.dateGiven)}</td><td>${val(r.administeredBy)}</td></tr>`).join('')}
      </tbody>
    </table>
  `
}

export async function exportHealthCertificatePdf(cert, clinic, logoUrl) {
  const qrPayload = cert.petId
    ? `${window.location.origin}/pets/${cert.petId}`
    : `Health Certificate ${cert.certNo} | Pet: ${cert.petName} | Owner: ${cert.ownerName} | Issued: ${cert.issueDate}`
  let qrDataUrl = ''
  try {
    qrDataUrl = await QRCode.toDataURL(qrPayload, { width: 140, margin: 1, color: { dark: '#111827', light: '#FFFFFF' } })
  } catch { /* ignore QR failure */ }

  const clinicName = clinic?.name || 'Hanna Pet Wellness Center'
  const clinicAddress = clinic?.address || ''
  const clinicPhone = clinic?.phone || ''
  const clinicEmail = clinic?.email || ''
  const generated = new Date().toLocaleString('en-US', {
    month: 'long', day: 'numeric', year: 'numeric',
    hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Asia/Manila',
  })

  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>Health Certificate ${esc(cert.certNo)} - ${esc(cert.petName)}</title>
<style>
  @page { size: A4; margin: 12mm 14mm; }
  * { box-sizing: border-box; }
  body { margin: 0; font-family: "Segoe UI", -apple-system, BlinkMacSystemFont, Roboto, Arial, sans-serif; color: #1f2937; font-size: 11px; line-height: 1.45; background: #fff; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .page { max-width: 794px; margin: 0 auto; padding: 6px 4px; }
  .header { display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; padding-bottom: 12px; border-bottom: 1.5px solid #d1d5db; }
  .clinic-brand { display: flex; align-items: flex-start; gap: 12px; max-width: 62%; }
  .clinic-logo { width: 54px; height: 54px; object-fit: contain; border-radius: 8px; flex: 0 0 54px; }
  .clinic-brand h1 { margin: 0 0 3px; font-size: 16px; font-weight: 700; color: #111827; }
  .clinic-brand p { margin: 1px 0; font-size: 10px; color: #4b5563; }
  .doc-title { text-align: right; }
  .doc-title h2 { margin: 0 0 4px; font-size: 18px; font-weight: 800; letter-spacing: .02em; color: #111827; }
  .doc-title p { margin: 1px 0; font-size: 10.5px; color: #4b5563; }
  .section { margin-top: 14px; }
  .section-title { margin: 0 0 6px; padding-bottom: 4px; border-bottom: 1px solid #e5e7eb; font-size: 11px; font-weight: 800; letter-spacing: .04em; text-transform: uppercase; color: #111827; }
  .kv-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 4px 20px; }
  .kv { display: grid; grid-template-columns: 110px 1fr; gap: 6px; font-size: 10.5px; }
  .kv.full { grid-column: 1 / -1; }
  .kv-k { font-weight: 700; color: #374151; }
  .kv-v { color: #111827; }
  table { width: 100%; border-collapse: collapse; margin-top: 4px; font-size: 10.5px; }
  th { text-align: left; padding: 6px 8px; background: #f3f4f6; font-weight: 700; color: #111827; border-bottom: 1px solid #d1d5db; }
  td { padding: 6px 8px; border-bottom: 1px solid #e5e7eb; color: #111827; }
  .empty { margin: 4px 0 0; font-style: italic; color: #6b7280; font-size: 10.5px; }
  .attest { margin: 6px 0 0; font-size: 10.5px; color: #1f2937; text-align: justify; }
  .sign-row { display: flex; justify-content: space-between; align-items: flex-end; gap: 20px; margin-top: 16px; }
  .qr-box { text-align: center; }
  .qr-box img { width: 82px; height: 82px; display: block; margin: 0 auto 4px; }
  .qr-box span { font-size: 9.5px; color: #6b7280; }
  .sig-box { width: 220px; text-align: center; }
  .sig-img { height: 46px; max-width: 190px; object-fit: contain; display: block; margin: 0 auto 2px; }
  .sig-space { height: 42px; }
  .sig-name { font-weight: 700; font-size: 11.5px; color: #111827; margin: 0; }
  .sig-line { border-top: 1px solid #374151; margin: 3px 0 4px; }
  .sig-cap { font-size: 9px; letter-spacing: .12em; color: #4b5563; margin: 0 0 3px; }
  .sig-meta { font-size: 9.5px; color: #4b5563; margin: 1px 0; }
  .disclaimer { margin-top: 16px; padding: 8px 12px; background: #f3f4f6; border-radius: 4px; text-align: center; font-size: 9px; color: #4b5563; line-height: 1.4; }
  .footer { margin-top: 12px; padding-top: 8px; border-top: 1px solid #e5e7eb; text-align: center; font-size: 9px; color: #6b7280; }
  .footer p { margin: 1px 0; }
  .no-print { display: flex; justify-content: flex-end; gap: 8px; margin-bottom: 12px; }
  .no-print button { padding: 7px 14px; border-radius: 8px; border: 1px solid #0e7c78; background: #0e7c78; color: #fff; font: 600 12px inherit; cursor: pointer; }
  .no-print button.quiet { background: #fff; color: #111827; border-color: #d1d5db; }
  @media print { .no-print { display: none; } .page { padding: 0; } }
</style>
</head>
<body>
<div class="page">
  <div class="no-print">
    <button class="quiet" onclick="window.close()">Close</button>
    <button onclick="window.print()">Print / Save as PDF</button>
  </div>

  <div class="header">
    <div class="clinic-brand">
      ${logoUrl ? `<img class="clinic-logo" src="${esc(logoUrl)}" alt="${esc(clinicName)}" />` : ''}
      <div>
        <h1>${esc(clinicName)}</h1>
        ${clinicAddress ? `<p>${esc(clinicAddress)}</p>` : ''}
        ${clinicPhone ? `<p>Contact: ${esc(clinicPhone)}</p>` : ''}
        ${clinicEmail ? `<p>Email: ${esc(clinicEmail)}</p>` : ''}
      </div>
    </div>
    <div class="doc-title">
      <h2>HEALTH CERTIFICATE</h2>
      <p>Certificate No: ${esc(cert.certNo)}</p>
      <p>Issue Date: ${longDate(cert.issueDate)}</p>
      <p>Valid Until: ${longDate(cert.validUntil)}</p>
    </div>
  </div>

  <div class="section">
    <h3 class="section-title">Owner Information</h3>
    <div class="kv-grid">
      <div class="kv"><span class="kv-k">Name:</span><span class="kv-v">${val(cert.ownerName)}</span></div>
      <div class="kv"><span class="kv-k">Contact:</span><span class="kv-v">${val(cert.ownerContact)}</span></div>
      <div class="kv full"><span class="kv-k">Address:</span><span class="kv-v">${val(cert.ownerAddress)}</span></div>
      <div class="kv"><span class="kv-k">TIN Number:</span><span class="kv-v">${val(cert.ownerTin)}</span></div>
      <div class="kv"><span class="kv-k">Passport No.:</span><span class="kv-v">${val(cert.ownerPassport)}</span></div>
    </div>
  </div>

  <div class="section">
    <h3 class="section-title">Pet Information</h3>
    <div class="kv-grid">
      <div class="kv"><span class="kv-k">Pet Name:</span><span class="kv-v">${val(cert.petName)}</span></div>
      <div class="kv"><span class="kv-k">Species:</span><span class="kv-v">${val(cert.petSpecies)}</span></div>
      <div class="kv"><span class="kv-k">Breed:</span><span class="kv-v">${val(cert.petBreed)}</span></div>
      <div class="kv"><span class="kv-k">Color:</span><span class="kv-v">${val(cert.petColor)}</span></div>
      <div class="kv"><span class="kv-k">Gender:</span><span class="kv-v">${val(cert.petGender)}</span></div>
      <div class="kv"><span class="kv-k">Date of Birth:</span><span class="kv-v">${longDate(cert.petBirthdate)}</span></div>
      <div class="kv"><span class="kv-k">Age:</span><span class="kv-v">${esc(petAge(cert.petBirthdate, cert.dateExamined || cert.issueDate))}</span></div>
      <div class="kv"><span class="kv-k">Microchip No.:</span><span class="kv-v">${val(cert.petMicrochip)}</span></div>
    </div>
  </div>

  <div class="section">
    <h3 class="section-title">Vaccination Details</h3>
    ${tableHtml(cert.vaccinations, 'No vaccination records available.', 'Vaccine Name')}
  </div>

  <div class="section">
    <h3 class="section-title">Deworming</h3>
    ${tableHtml(cert.deworming, 'No deworming records available.', 'Treatment')}
  </div>

  ${cert.tickFlea?.length ? `
  <div class="section">
    <h3 class="section-title">Tick / Flea Prevention</h3>
    ${tableHtml(cert.tickFlea, 'No tick/flea records available.', 'Treatment')}
  </div>` : ''}

  <div class="section">
    <h3 class="section-title">Travel Information</h3>
    <div class="kv-grid">
      <div class="kv"><span class="kv-k">Destination:</span><span class="kv-v">${val(cert.destination)}</span></div>
      <div class="kv"><span class="kv-k">Travel Date:</span><span class="kv-v">${longDate(cert.travelDate)}</span></div>
      <div class="kv"><span class="kv-k">Mode of Travel:</span><span class="kv-v">${val(cert.modeOfTravel)}</span></div>
      <div class="kv"><span class="kv-k">Carrier:</span><span class="kv-v">${val(cert.carrier)}</span></div>
    </div>
  </div>

  <div class="section">
    <h3 class="section-title">Health Certification</h3>
    <p class="attest">
      I, the undersigned licensed veterinarian, hereby certify that I have examined the above-described animal on ${longDate(cert.dateExamined)} and
      found it to be healthy, free from clinical signs of infectious or contagious diseases, and fit for travel. The animal has been vaccinated
      as indicated above and meets the health requirements for travel to the stated destination.
    </p>
  </div>

  <div class="section">
    <h3 class="section-title">Veterinarian Certification</h3>
    <div class="kv-grid">
      <div class="kv"><span class="kv-k">Veterinarian:</span><span class="kv-v">${val(cert.vetName)}</span></div>
      <div class="kv"><span class="kv-k">License No.:</span><span class="kv-v">${val(cert.vetLicenseNo)}</span></div>
      <div class="kv"><span class="kv-k">License Expiry:</span><span class="kv-v">${longDate(cert.vetLicenseExpiry)}</span></div>
      <div class="kv"><span class="kv-k">PTR No.:</span><span class="kv-v">${val(cert.vetPtrNo)}</span></div>
      <div class="kv"><span class="kv-k">Clinic:</span><span class="kv-v">${esc(clinicName)}</span></div>
      <div class="kv"><span class="kv-k">Clinic Contact:</span><span class="kv-v">${val(clinicPhone)}</span></div>
      <div class="kv full"><span class="kv-k">Clinic Address:</span><span class="kv-v">${val(clinicAddress)}</span></div>
    </div>

    <div class="sign-row">
      <div class="qr-box">
        ${qrDataUrl ? `<img src="${qrDataUrl}" alt="Pet QR Code" /><span>Pet QR Code</span>` : ''}
      </div>
      <div class="sig-box">
        ${cert.signatureData ? `<img class="sig-img" src="${cert.signatureData}" alt="Veterinarian Signature" />` : '<div class="sig-space"></div>'}
        <p class="sig-name">${val(cert.vetName)}</p>
        <div class="sig-line"></div>
        <p class="sig-cap">VETERINARIAN SIGNATURE</p>
        <p class="sig-meta">License: ${val(cert.vetLicenseNo)}</p>
        ${cert.vetLicenseExpiry ? `<p class="sig-meta">Expiry: ${longDate(cert.vetLicenseExpiry)}</p>` : ''}
        ${cert.vetPtrNo ? `<p class="sig-meta">PTR: ${val(cert.vetPtrNo)}</p>` : ''}
        <p class="sig-meta">${longDate(cert.dateExamined)}</p>
      </div>
    </div>
  </div>

  <div class="disclaimer">
    This certificate is issued for the purpose of pet travel and is valid for a limited period as determined by the destination country’s import requirements.
    The pet owner is responsible for verifying and complying with all entry requirements of the destination country. This certificate does not guarantee
    entry and the issuing clinic bears no liability for denied entry.
  </div>

  <div class="footer">
    <p>This veterinary health certificate was issued by ${esc(clinicName)}.</p>
    ${clinicPhone || clinicEmail ? `<p>For inquiries, please contact us at ${[clinicPhone, clinicEmail].filter(Boolean).map(esc).join(' or ')}</p>` : ''}
    <p>Generated on ${esc(generated)}</p>
  </div>
</div>
<script>
  window.addEventListener('load', () => { setTimeout(() => window.print(), 250) });
</script>
</body>
</html>`

  const win = window.open('', '_blank', 'width=900,height=1050')
  if (!win) throw new Error('Pop-up blocked. Please allow pop-ups for this site to export the PDF.')
  win.document.open()
  win.document.write(html)
  win.document.close()
}
