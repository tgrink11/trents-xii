// POST /api/request-report
// Saves the visitor as a lead, then emails them the Palantir research report
// and the podcast link. Nothing is handed out on the page itself: the email is
// the only way to get either one.

const PODCAST_URL = 'https://youtu.be/MJT2Xc09grk'
const PODCAST_TITLE = 'Why Palantir Stock Might Not Double'
const PDF_PATH = '/PLTR-Full-Financial-Health-Report-2026-11-29.pdf'
const LEAD_SOURCE = 'pltr-podcast-landing'

// Same leads table the white paper pages write to. This is the publishable
// key, which can only insert (Row Level Security), so it is safe to ship.
const LEADS_URL = process.env.LEADS_SUPABASE_URL || 'https://zyglbzqkkobgiirelskm.supabase.co'
const LEADS_KEY = process.env.LEADS_SUPABASE_KEY || 'sb_publishable_8o7eoIwUigtWzg8fcvaAug__8CA0t5l'

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/

function siteUrl() {
  const raw = process.env.SITE_URL || process.env.VERCEL_PROJECT_PRODUCTION_URL || ''
  if (!raw) return ''
  return (raw.startsWith('http') ? raw : `https://${raw}`).replace(/\/+$/, '')
}

function esc(s) {
  return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
}

async function saveLead(firstName, email) {
  const res = await fetch(`${LEADS_URL}/rest/v1/leads`, {
    method: 'POST',
    headers: {
      apikey: LEADS_KEY,
      Authorization: `Bearer ${LEADS_KEY}`,
      'Content-Type': 'application/json',
      Prefer: 'return=minimal',
    },
    body: JSON.stringify({ first_name: firstName, email, source: LEAD_SOURCE }),
  })
  // 409 = this email is already on the list. They still get the email.
  if (!res.ok && res.status !== 409) throw new Error(`leads insert failed: HTTP ${res.status}`)
}

function emailHtml(firstName, pdfUrl) {
  const button = (href, label, bg) => `
    <a href="${href}" style="display:inline-block;background:${bg};color:#ffffff;padding:13px 24px;border-radius:8px;text-decoration:none;font-weight:700;font-size:15px">${label}</a>`
  return `
  <div style="font-family:-apple-system,'Segoe UI',Helvetica,Arial,sans-serif;max-width:560px;margin:0 auto;color:#1c2530;line-height:1.6">
    <div style="background:#0f2e4d;padding:22px 26px;border-radius:12px 12px 0 0">
      <div style="color:#ffb3b3;font-size:12px;letter-spacing:.16em;text-transform:uppercase;font-weight:700">Best of Us Investors</div>
      <div style="color:#ffffff;font-size:22px;font-weight:800;margin-top:6px">${PODCAST_TITLE}</div>
    </div>
    <div style="border:1px solid #e2e8f0;border-top:none;padding:26px;border-radius:0 0 12px 12px">
      <p style="font-size:16px;margin:0 0 14px">Hi ${esc(firstName)},</p>
      <p style="font-size:16px;margin:0 0 20px">Here are the podcast and the research report you asked for.</p>

      <p style="font-size:15px;margin:0 0 8px"><strong>1. Watch the podcast</strong><br>How a company this strong can still be a hard stock to buy.</p>
      <p style="margin:0 0 22px">${button(PODCAST_URL, '▶ Watch the podcast', '#991B1F')}</p>

      <p style="font-size:15px;margin:0 0 8px"><strong>2. Read the report</strong><br>Palantir: Full Financial Health Analysis, November 29, 2026. 29 pages.</p>
      <p style="margin:0 0 24px">${button(pdfUrl, '⬇ Open the report (PDF)', '#174B7A')}</p>

      <p style="font-size:15px;margin:0 0 4px">Live Loud!</p>
      <p style="font-size:15px;margin:0">Best of Us Investors</p>

      <p style="font-size:12px;color:#7a8a9a;border-top:1px solid #e2e8f0;margin:24px 0 0;padding-top:14px">
        You are getting this email because you asked for it at our Palantir podcast page. Educational research only.
        Not investment advice or a recommendation to buy or sell any security. Price targets and probabilities are
        Best of Us Investors estimates, not company guidance. Past performance and projections do not guarantee future results.
      </p>
    </div>
  </div>`
}

function emailText(firstName, pdfUrl) {
  return [
    `Hi ${firstName},`,
    '',
    'Here are the podcast and the research report you asked for.',
    '',
    `1. Watch the podcast, "${PODCAST_TITLE}":`,
    PODCAST_URL,
    '',
    '2. Read the report, Palantir: Full Financial Health Analysis (29 pages, PDF):',
    pdfUrl,
    '',
    'Live Loud!',
    'Best of Us Investors',
    '',
    'You are getting this email because you asked for it at our Palantir podcast page. Educational research only. Not investment advice.',
  ].join('\n')
}

async function sendEmail(firstName, email) {
  const pdfUrl = siteUrl() + PDF_PATH
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: process.env.EMAIL_FROM,
      to: [email],
      ...(process.env.EMAIL_REPLY_TO ? { reply_to: process.env.EMAIL_REPLY_TO } : {}),
      subject: 'Your Palantir podcast and research report',
      html: emailHtml(firstName, pdfUrl),
      text: emailText(firstName, pdfUrl),
    }),
  })
  if (!res.ok) {
    const detail = await res.text().catch(() => '')
    throw new Error(`Resend HTTP ${res.status} ${detail.slice(0, 300)}`)
  }
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST')
    return res.status(405).json({ ok: false, error: 'Method not allowed.' })
  }

  let body = req.body
  if (typeof body === 'string') {
    try { body = JSON.parse(body) } catch { body = null }
  }
  if (!body || typeof body !== 'object') {
    return res.status(400).json({ ok: false, error: 'Please enter your name and email.' })
  }

  // Hidden field real visitors never see. A filled one is a bot: answer as if
  // it worked and do nothing.
  if (body.company) return res.status(200).json({ ok: true })

  const firstName = String(body.first_name || '').trim().replace(/\s+/g, ' ').slice(0, 60)
  const email = String(body.email || '').trim().toLowerCase().slice(0, 200)
  if (!firstName) return res.status(400).json({ ok: false, error: 'Please enter your first name.' })
  if (!EMAIL_RE.test(email)) return res.status(400).json({ ok: false, error: 'Please enter a valid email address.' })

  // Refuse before saving anything if this deployment cannot send email, so a
  // visitor is never told "check your inbox" for an email that will not come.
  if (!process.env.RESEND_API_KEY || !process.env.EMAIL_FROM || !siteUrl()) {
    console.error('request-report: RESEND_API_KEY, EMAIL_FROM and SITE_URL must all be set')
    return res.status(503).json({ ok: false, error: 'We can’t send email right now. Please try again a little later.' })
  }

  try {
    await saveLead(firstName, email)
  } catch (err) {
    // Losing the lead record should not cost the visitor their email.
    console.error('request-report:', err.message)
  }

  try {
    await sendEmail(firstName, email)
  } catch (err) {
    console.error('request-report:', err.message)
    return res.status(502).json({ ok: false, error: 'We couldn’t send your email just now. Please try again in a minute.' })
  }

  return res.status(200).json({ ok: true })
}
