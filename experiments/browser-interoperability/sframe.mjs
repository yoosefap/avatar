// Capability check only. No device permissions, network service or key material.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'

function support() {
  const names = [
    'RTCRtpScriptTransform',
    'SFrameTransform',
    'RTCRtpSFrameEncryptor',
    'RTCRtpSFrameDecryptor',
  ]
  return {
    secure: globalThis.isSecureContext,
    ...Object.fromEntries(names.map((name) => [name, typeof globalThis[name]])),
  }
}

const channel = process.env.BROWSER || 'chrome'
const browser = await chromium.launch({ channel })
try {
  const page = await browser.newPage()
  await page.route('**/*', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: '<title>Local probe</title>',
    }),
  )
  await page.goto('http://127.0.0.1/')
  const main = await page.evaluate(support)
  const worker = await page.evaluate(async (source) => {
    const url = URL.createObjectURL(
      new Blob([source], { type: 'text/javascript' }),
    )
    const w = new Worker(url)
    try {
      return await new Promise((resolve, reject) => {
        const timer = setTimeout(
          () => reject(new Error('Worker timeout')),
          5000,
        )
        w.onmessage = ({ data }) => {
          clearTimeout(timer)
          resolve(data)
        }
        w.onerror = () => reject(new Error('Worker failed'))
      })
    } finally {
      w.terminate()
      URL.revokeObjectURL(url)
    }
  }, `postMessage((${support})())`)
  assert(main.secure && worker.secure)
  console.log({ channel, version: browser.version(), main, worker })
} finally {
  await browser.close()
}
