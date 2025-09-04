# Remote Device Panel (Browser-only)

A professional single-page web app that runs in the **mobile browser** and—*with user consent*—can:
- Show live **camera** and take **snapshots**
- **Record audio** (WebM)
- Get **GPS** location (single or continuous)
- Read basic **device**, **network**, and **battery** info
- Read/Write **clipboard** (where supported)
- **Vibrate** the device
- Gather **motion/orientation** sensor data
- **Upload** captured data (image/audio/JSON) to a server endpoint you control

> No native app is required. Works over HTTPS (or `http://localhost`).

## Files
- `index.html` — UI and wiring
- `styles.css` — clean, responsive styling (dark UI)
- `app.js` — all logic
- You must provide a backend endpoint to receive uploads (default `/api/upload`).

## Running locally
```bash
# Python 3
cd remote_device_panel
python3 -m http.server 8080
# Open http://localhost:8080 in your phone (same network) or use HTTPS via a reverse proxy.
```

### Important
- Most browsers require **HTTPS** for camera/mic/geo. Use a proper cert in production.
- Some APIs (battery, network) are experimental and may not be available on all browsers.
- iOS requires user gestures to enable Motion/Orientation.

## Backend example (Node/Express)
```js
import express from 'express'
import multer from 'multer'
const app = express()
const upload = multer({ limits: { fileSize: 50 * 1024 * 1024 } })

app.use(express.json({ limit: '5mb' }))

app.post('/api/upload', upload.single('file'), (req, res) => {
  const meta = req.body.meta ? JSON.parse(req.body.meta) : {}
  console.log('Upload:', { filename: req.file?.originalname, size: req.file?.size, meta })
  res.send('ok')
})

app.post('/api/upload', (req, res) => {
  // This route also handles JSON-only payloads (no file)
  console.log('JSON upload:', req.body)
  res.send('ok')
})

app.listen(3000, () => console.log('Server running on :3000'))
```

## Security & Consent
This app **asks the user** for permissions before accessing camera/mic/GPS/etc. Do not use it without clear consent.
