// Remote Device Panel - Frontend
// Note: For camera/mic/geo to work, run over HTTPS or localhost.

const $ = (sel) => document.querySelector(sel)
const log = (el, ...args) => {
  el.textContent = [new Date().toLocaleTimeString(), ...args].join(' ') + '\n' + el.textContent
}

const state = {
  stream: null,
  facingMode: 'environment',
  recorder: null,
  chunks: [],
  watchId: null,
  lastSnapshotBlob: null,
  lastAudioBlob: null,
  lastLocation: null,
  deviceInfo: null,
  sensorsOn: false,
  sensorData: { orientation: null, motion: null },
  battery: null
}

const cfg = window.APP_CONFIG || { uploadEndpoint: '/api/upload' }

// ----- Permissions helpers -----
async function queryPerm(name) {
  try {
    const st = await navigator.permissions.query({ name })
    return st.state // 'granted' | 'denied' | 'prompt'
  } catch (e) {
    return 'unknown'
  }
}
function setBadge(id, state) {
  const el = $(id)
  el.classList.remove('ok','warn','bad')
  el.textContent = el.textContent.split(':')[0] + ': ' + state
  if (state === 'granted') el.classList.add('ok')
  else if (state === 'prompt' || state === 'unknown') el.classList.add('warn')
  else el.classList.add('bad')
}
async function refreshPermBadges() {
  setBadge('#perm-camera', await queryPerm('camera'))
  setBadge('#perm-mic', await queryPerm('microphone'))
  setBadge('#perm-geo', await queryPerm('geolocation'))
  // notifications / clipboard aren't standard in Permissions API
  setBadge('#perm-notif', Notification?.permission || 'unknown')
  setBadge('#perm-clip', 'unknown')
}

// ----- Camera -----
async function startCamera() {
  const constraints = {
    audio: false,
    video: { facingMode: state.facingMode }
  }
  try {
    state.stream = await navigator.mediaDevices.getUserMedia(constraints)
    $('#video').srcObject = state.stream
    log($('#camera-log'), 'Camera started:', state.facingMode)
    await refreshPermBadges()
  } catch (e) {
    log($('#camera-log'), 'Camera error:', e.message)
  }
}
function stopCamera() {
  if (state.stream) {
    state.stream.getTracks().forEach(t => t.stop())
    $('#video').srcObject = null
    state.stream = null
    log($('#camera-log'), 'Camera stopped')
  }
}
function snapshot() {
  const video = $('#video')
  const canvas = $('#canvas')
  const ctx = canvas.getContext('2d')
  canvas.width = video.videoWidth || 1280
  canvas.height = video.videoHeight || 720
  ctx.drawImage(video, 0, 0, canvas.width, canvas.height)
  canvas.toBlob((blob) => {
    state.lastSnapshotBlob = blob
    log($('#camera-log'), `Snapshot taken (${(blob?.size||0)} bytes)`)
  }, 'image/png', 1.0)
}

// ----- Audio -----
async function startRec() {
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
    state.recorder = new MediaRecorder(stream, { mimeType: 'audio/webm' })
    state.chunks = []
    state.recorder.ondataavailable = (e) => state.chunks.push(e.data)
    state.recorder.onstop = () => {
      const blob = new Blob(state.chunks, { type: 'audio/webm' })
      state.lastAudioBlob = blob
      const url = URL.createObjectURL(blob)
      $('#audio').src = url
      const link = $('#audio-link')
      link.href = url
      link.classList.remove('hidden')
      $('#btn-upload-audio').classList.remove('hidden')
      log($('#audio-log'), `Audio ready (${blob.size} bytes)`)
    }
    state.recorder.start()
    $('#btn-stop-rec').disabled = false
    log($('#audio-log'), 'Recording started')
    await refreshPermBadges()
  } catch (e) {
    log($('#audio-log'), 'Mic error:', e.message)
  }
}
function stopRec() {
  if (state.recorder && state.recorder.state !== 'inactive') {
    state.recorder.stop()
    $('#btn-stop-rec').disabled = true
    log($('#audio-log'), 'Recording stopped')
  }
}

// ----- Location -----
function getLocation() {
  if (!navigator.geolocation) return log($('#geo-out'), 'Geolocation not supported')
  navigator.geolocation.getCurrentPosition(
    (pos) => {
      state.lastLocation = pos.coords
      log($('#geo-out'), JSON.stringify(pos.coords, null, 2))
      refreshPermBadges()
    },
    (err) => log($('#geo-out'), 'GPS error:', err.message),
    { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
  )
}
function watchLocation() {
  if (!navigator.geolocation) return
  if (state.watchId) return
  state.watchId = navigator.geolocation.watchPosition(
    (pos) => {
      state.lastLocation = pos.coords
      log($('#geo-out'), 'Watch:', JSON.stringify(pos.coords))
    },
    (err) => log($('#geo-out'), 'Watch error:', err.message),
    { enableHighAccuracy: true, timeout: 10000, maximumAge: 2000 }
  )
}
function clearWatch() {
  if (state.watchId) {
    navigator.geolocation.clearWatch(state.watchId)
    state.watchId = null
    log($('#geo-out'), 'Watch cleared')
  }
}

// ----- Device Info -----
async function getDeviceInfo() {
  const nav = window.navigator
  const info = {
    userAgent: nav.userAgent,
    platform: nav.platform,
    language: nav.language,
    languages: nav.languages,
    hardwareConcurrency: nav.hardwareConcurrency,
    deviceMemory: nav.deviceMemory,
    onLine: nav.onLine,
    connection: (() => {
      const c = nav.connection || nav.mozConnection || nav.webkitConnection
      if (!c) return null
      return {
        downlink: c.downlink, effectiveType: c.effectiveType, rtt: c.rtt, saveData: c.saveData
      }
    })(),
    screen: { width: screen.width, height: screen.height, availWidth: screen.availWidth, availHeight: screen.availHeight, pixelRatio: window.devicePixelRatio },
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone
  }
  state.deviceInfo = info
  $('#device-out').textContent = JSON.stringify(info, null, 2)
}

// ----- Sensors -----
function startSensors() {
  if (state.sensorsOn) return
  const oriHandler = (e) => {
    state.sensorData.orientation = { alpha: e.alpha, beta: e.beta, gamma: e.gamma, abs: e.absolute }
    $('#sensor-out').textContent = JSON.stringify(state.sensorData, null, 2)
  }
  const motHandler = (e) => {
    state.sensorData.motion = {
      acc: e.acceleration, accG: e.accelerationIncludingGravity, rot: e.rotationRate, interval: e.interval
    }
    $('#sensor-out').textContent = JSON.stringify(state.sensorData, null, 2)
  }
  window._oriHandler = oriHandler
  window._motHandler = motHandler

  // iOS requires permission for device motion/orientation
  if (typeof DeviceMotionEvent !== 'undefined' && typeof DeviceMotionEvent.requestPermission === 'function') {
    DeviceMotionEvent.requestPermission().then(res => console.log('Motion perm:', res)).catch(()=>{})
  }
  if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') {
    DeviceOrientationEvent.requestPermission().then(res => console.log('Orientation perm:', res)).catch(()=>{})
  }

  window.addEventListener('deviceorientation', oriHandler)
  window.addEventListener('devicemotion', motHandler)
  state.sensorsOn = true
}
function stopSensors() {
  if (!state.sensorsOn) return
  window.removeEventListener('deviceorientation', window._oriHandler)
  window.removeEventListener('devicemotion', window._motHandler)
  state.sensorsOn = false
}

// ----- Battery & Network -----
async function refreshBattery() {
  try {
    const b = await navigator.getBattery()
    state.battery = { charging: b.charging, level: b.level, chargingTime: b.chargingTime, dischargingTime: b.dischargingTime }
    $('#battery-out').textContent = 'Battery:\\n' + JSON.stringify(state.battery, null, 2)
  } catch (e) {
    $('#battery-out').textContent = 'Battery API not available'
  }
}
function refreshNetwork() {
  const n = navigator.connection || navigator.mozConnection || navigator.webkitConnection
  const info = n ? { downlink: n.downlink, effectiveType: n.effectiveType, rtt: n.rtt, saveData: n.saveData } : 'Network Info API not available'
  $('#net-out').textContent = 'Network:\\n' + JSON.stringify(info, null, 2)
}

// ----- Upload helper -----
async function uploadBlob(name, blob, extra = {}) {
  if (!blob) return alert('Nothing to upload')
  const fd = new FormData()
  fd.append('file', blob, name)
  fd.append('meta', JSON.stringify({ ua: navigator.userAgent, ts: Date.now(), ...extra }))
  const res = await fetch(cfg.uploadEndpoint, { method: 'POST', body: fd })
  const txt = await res.text()
  alert('Upload response: ' + txt)
}
async function uploadJSON(name, obj) {
  const res = await fetch(cfg.uploadEndpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, ua: navigator.userAgent, ts: Date.now(), data: obj })
  })
  const txt = await res.text()
  alert('Upload response: ' + txt)
}

// ----- Clipboard / Notifications / Vibrate -----
async function copyToClipboard() {
  try {
    await navigator.clipboard.writeText('Hello from Remote Device Panel')
    log($('#clipboard-out'), 'Copied text to clipboard.')
  } catch (e) {
    log($('#clipboard-out'), 'Copy failed:', e.message)
  }
}
async function readClipboard() {
  try {
    const txt = await navigator.clipboard.readText()
    log($('#clipboard-out'), 'Clipboard:', JSON.stringify(txt))
  } catch (e) {
    log($('#clipboard-out'), 'Read failed:', e.message)
  }
}
async function notifyLocal() {
  try {
    if (Notification.permission !== 'granted') {
      await Notification.requestPermission()
    }
    if (Notification.permission === 'granted') {
      new Notification('Remote Device Panel', { body: 'Hello there 👋', silent: false })
    }
  } catch (e) {
    console.warn(e)
  }
}
function vibrateNow() {
  if ('vibrate' in navigator) {
    navigator.vibrate([80, 40, 120])
  } else alert('Vibration API not supported')
}

// ----- UI wiring -----
function bindUI() {
  $('#btn-ask-perms').onclick = async () => {
    // Trigger prompts by touching APIs
    await startCamera(); stopCamera();
    await startRec(); stopRec();
    getLocation();
    notifyLocal();
  }
  $('#btn-start-cam').onclick = startCamera
  $('#btn-stop-cam').onclick = stopCamera
  $('#btn-snapshot').onclick = snapshot
  $('#btn-switch-cam').onclick = async () => {
    state.facingMode = (state.facingMode === 'user') ? 'environment' : 'user'
    if (state.stream) { stopCamera(); await startCamera(); }
  }
  $('#btn-download-img').onclick = () => {
    if (!state.lastSnapshotBlob) return alert('No snapshot yet')
    const a = document.createElement('a')
    a.href = URL.createObjectURL(state.lastSnapshotBlob)
    a.download = 'snapshot.png'
    a.click()
  }
  $('#btn-upload-img').onclick = () => uploadBlob('snapshot.png', state.lastSnapshotBlob, { type: 'image' })

  $('#btn-start-rec').onclick = startRec
  $('#btn-stop-rec').onclick = stopRec
  $('#btn-upload-audio').onclick = () => uploadBlob('recording.webm', state.lastAudioBlob, { type: 'audio' })

  $('#btn-get-location').onclick = getLocation
  $('#btn-watch-location').onclick = watchLocation
  $('#btn-clear-watch').onclick = clearWatch
  $('#btn-upload-location').onclick = () => uploadJSON('location', state.lastLocation || {})

  $('#btn-refresh-device').onclick = getDeviceInfo
  $('#btn-upload-device').onclick = () => uploadJSON('deviceInfo', state.deviceInfo || {})

  $('#btn-start-sensors').onclick = startSensors
  $('#btn-stop-sensors').onclick = stopSensors
  $('#btn-upload-sensors').onclick = () => uploadJSON('sensors', state.sensorData || {})

  $('#btn-upload-stats').onclick = () => uploadJSON('stats', {
    network: $('#net-out').textContent,
    battery: $('#battery-out').textContent
  })

  $('#btn-copy').onclick = copyToClipboard
  $('#btn-paste').onclick = readClipboard
  $('#btn-notify').onclick = notifyLocal
  $('#btn-vibrate').onclick = vibrateNow
}

async function init() {
  bindUI()
  refreshPermBadges()
  getDeviceInfo()
  refreshNetwork()
  refreshBattery()
}
init()
