const GRID_SIZE = 12;
const MATCH_THRESHOLD = 0.72;

function computeSignatureFromSource(element, sourceWidth, sourceHeight) {
  if (!sourceWidth || !sourceHeight) {
    return null;
  }
  const canvas = document.createElement("canvas");
  canvas.width = GRID_SIZE;
  canvas.height = GRID_SIZE;
  const ctx = canvas.getContext("2d");

  // Center-crop to a square so camera and photo aspect ratios align.
  const side = Math.min(sourceWidth, sourceHeight);
  const startX = (sourceWidth - side) / 2;
  const startY = (sourceHeight - side) / 2;
  ctx.drawImage(element, startX, startY, side, side, 0, 0, GRID_SIZE, GRID_SIZE);

  const pixels = ctx.getImageData(0, 0, GRID_SIZE, GRID_SIZE).data;
  const raw = [];
  let sum = 0;
  for (let i = 0; i < pixels.length; i = i + 4) {
    const r = pixels[i] / 255;
    const g = pixels[i + 1] / 255;
    const b = pixels[i + 2] / 255;
    raw.push(r, g, b);
    sum = sum + r + g + b;
  }

  // Mean-center the values so bright vs. shaded lighting matches better.
  const mean = sum / raw.length;
  const centered = [];
  for (let i = 0; i < raw.length; i++) {
    centered.push(Number((raw[i] - mean).toFixed(4)));
  }
  return centered;
}

export function extractSignatureFromVideo(videoElement) {
  if (!videoElement || videoElement.readyState < 2) {
    return null;
  }
  return computeSignatureFromSource(
    videoElement,
    videoElement.videoWidth,
    videoElement.videoHeight
  );
}

export function extractSignatureFromFile(file) {
  return new Promise(function (resolve, reject) {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = function () {
      const signature = computeSignatureFromSource(img, img.naturalWidth, img.naturalHeight);
      URL.revokeObjectURL(url);
      resolve(signature);
    };
    img.onerror = function () {
      URL.revokeObjectURL(url);
      reject(new Error("Could not read image"));
    };
    img.src = url;
  });
}

function cosineSimilarity(vecA, vecB) {
  if (!vecA || !vecB || vecA.length !== vecB.length) {
    return 0;
  }
  let dot = 0;
  let magA = 0;
  let magB = 0;
  for (let i = 0; i < vecA.length; i++) {
    dot = dot + vecA[i] * vecB[i];
    magA = magA + vecA[i] * vecA[i];
    magB = magB + vecB[i] * vecB[i];
  }
  const denom = Math.sqrt(magA) * Math.sqrt(magB);
  if (denom === 0) {
    return 0;
  }
  return dot / denom;
}

export function findBestVisualMatch(videoElement, nearbyItems) {
  const frameSig = extractSignatureFromVideo(videoElement);
  if (!frameSig) {
    return null;
  }

  let bestSource = null;
  let bestScore = 0;
  for (let i = 0; i < nearbyItems.length; i++) {
    const source = nearbyItems[i].source;
    const savedList = source.visualSignatures;
    if (!Array.isArray(savedList) || savedList.length === 0) {
      continue;
    }
    for (let j = 0; j < savedList.length; j++) {
      const score = cosineSimilarity(frameSig, savedList[j]);
      if (score > bestScore) {
        bestScore = score;
        bestSource = source;
      }
    }
  }

  if (bestSource && bestScore >= MATCH_THRESHOLD) {
    return { source: bestSource, score: bestScore };
  }
  return null;
}
