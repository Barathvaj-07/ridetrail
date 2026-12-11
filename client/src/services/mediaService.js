/**
 * Media Upload Service
 * - Compresses images client-side via HTML5 Canvas (max 1440px, JPEG 0.84)
 * - Re-encoding through Canvas strips EXIF GPS & camera metadata by default!
 * - If user explicitly opts in (`includeGps: true`), attaches browser coordinates cleanly.
 * - Uploads via XMLHttpRequest with real 0-100% progress callbacks.
 */

import { getAuthToken } from './api.js';

const API_BASE = import.meta.env.VITE_API_URL || '/api';

async function compressImageAndStripExif(file, maxDim = 1440, quality = 0.84) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const objectUrl = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      let { width, height } = img;
      if (width > maxDim || height > maxDim) {
        if (width > height) {
          height = Math.round((height * maxDim) / width);
          width = maxDim;
        } else {
          width = Math.round((width * maxDim) / height);
          height = maxDim;
        }
      }
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0, width, height);
      canvas.toBlob(
        (blob) => {
          if (!blob) return reject(new Error('Image compression failed'));
          const safeName = file.name.replace(/\.[^.]+$/, '.jpg');
          resolve(new File([blob], safeName, { type: 'image/jpeg' }));
        },
        'image/jpeg',
        quality
      );
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Failed to decode image'));
    };
    img.src = objectUrl;
  });
}

function getOptionalGps() {
  return new Promise((resolve) => {
    if (!navigator.geolocation) return resolve(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
      () => resolve(null),
      { timeout: 4000 }
    );
  });
}

export async function uploadMediaFiles(files, { includeGps = false, onProgress } = {}) {
  const preparedFiles = [];
  for (const file of files) {
    if (file.size > 15 * 1024 * 1024) {
      throw new Error(`"${file.name}" exceeds the 15 MB file limit.`);
    }
    if (file.type.startsWith('image/')) {
      const compressed = await compressImageAndStripExif(file);
      preparedFiles.push(compressed);
    } else if (file.type.startsWith('video/')) {
      preparedFiles.push(file);
    } else {
      throw new Error(`Unsupported file type: ${file.type}`);
    }
  }

  let gpsCoords = null;
  if (includeGps) {
    gpsCoords = await getOptionalGps();
  }

  const formData = new FormData();
  preparedFiles.forEach((f) => formData.append('files', f));

  const uploaded = await new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `${API_BASE}/uploads`);
    const token = getAuthToken();
    if (token) xhr.setRequestHeader('Authorization', `Bearer ${token}`);

    xhr.upload.onprogress = (evt) => {
      if (evt.lengthComputable && onProgress) {
        onProgress(Math.round((evt.loaded / evt.total) * 100));
      }
    };

    xhr.onload = () => {
      try {
        const data = JSON.parse(xhr.responseText || '{}');
        if (xhr.status >= 200 && xhr.status < 300) {
          resolve(data.files || []);
        } else {
          reject(new Error(data.error || `Upload failed (${xhr.status})`));
        }
      } catch {
        reject(new Error('Invalid upload response'));
      }
    };
    xhr.onerror = () => reject(new Error('Network error during upload'));
    xhr.send(formData);
  });

  return uploaded.map((item) => ({
    ...item,
    hasGps: Boolean(includeGps && gpsCoords),
    ...(includeGps && gpsCoords ? { lat: gpsCoords.lat, lng: gpsCoords.lng } : {}),
  }));
}
