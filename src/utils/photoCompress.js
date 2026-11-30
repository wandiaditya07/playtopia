/**
 * Shared canvas scaler that outputs a compact JPEG data URL for both file uploads and live camera frames.
 */
function drawScaledToJpegDataUrl(
  sourceEl,
  srcWidth,
  srcHeight,
  { maxDimension = 640, quality = 0.75, mirrorHorizontal = false } = {}
) {
  let width = Math.max(1, Number(srcWidth) || 640)
  let height = Math.max(1, Number(srcHeight) || 480)

  if (width > maxDimension || height > maxDimension) {
    const ratio = Math.min(maxDimension / width, maxDimension / height)
    width = Math.max(1, Math.round(width * ratio))
    height = Math.max(1, Math.round(height * ratio))
  }

  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, width, height)

  if (mirrorHorizontal) {
    ctx.translate(width, 0)
    ctx.scale(-1, 1)
  }

  ctx.drawImage(sourceEl, 0, 0, width, height)
  return canvas.toDataURL('image/jpeg', quality)
}

/**
 * Compress and resize an image file (upload from gallery) in the browser.
 */
export function compressSelfieFile(file, options = {}) {
  return new Promise((resolve, reject) => {
    if (!file || !file.type?.startsWith('image/')) {
      reject(new Error('File yang dipilih harus berupa gambar (JPG/PNG/WEBP).'))
      return
    }

    const objectUrl = URL.createObjectURL(file)
    const img = new Image()

    img.onload = () => {
      try {
        resolve(drawScaledToJpegDataUrl(img, img.width, img.height, options))
      } catch (err) {
        reject(new Error(err?.message || 'Gagal memproses foto selfie.'))
      } finally {
        URL.revokeObjectURL(objectUrl)
      }
    }

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl)
      reject(new Error('Gambar tidak valid atau rusak. Silakan pilih ulang foto.'))
    }

    img.src = objectUrl
  })
}

/**
 * Capture a frame directly from an active <video> element into a compact JPEG data URL.
 */
export function captureVideoFrameAsJpeg(videoEl, options = {}) {
  if (!videoEl || !videoEl.videoWidth || !videoEl.videoHeight) {
    throw new Error('Kamera belum siap. Tunggu sebentar lalu coba lagi.')
  }
  return drawScaledToJpegDataUrl(videoEl, videoEl.videoWidth, videoEl.videoHeight, options)
}
