// main.js
// MediaPipe 3D Face Mesh + PixiJS Morphing Integration

// Configuration
const CONFIG = {
  canvasSize: { w: 640, h: 480 },
  smoothing: 0.65,
  targetFPS: 30,
  defaultOverlayImage: 'face.jpg',
  morphStrength: 0.8,
  meshDensity: 50,
  faceMaskOnly: false,  // DISABLED - no face masking to prevent holes
  showWireframe: false,
  showLandmarks: true,
  
  // Precise cutout settings
  eyeCutoutSettings: {
    radiusScaleX: 0.35,  // How much of eye width to cut (35% = iris + pupil area)
    radiusScaleY: 0.4,   // How much of eye height to cut
    preciseBoundary: true // Use precise eye contour detection
  },
  
  mouthCutoutSettings: {
    interiorScale: 0.6,   // Scale factor for mouth interior (60% of lip boundary)
    verticalScale: 0.7,   // Vertical scaling for mouth opening
    preciseLipDetection: true // Use precise lip boundary detection
  },
  
  // MediaPipe face landmark indices for key points
  landmarks: {
    leftTemple: 127,
    rightTemple: 356,
    chin: 152,
    noseBridge: 6,
    leftEye: 33,
    rightEye: 362,
    mouth: [61, 291, 39, 181], // corners and center points
    
    // Precise eye regions (iris + pupil areas)
    leftEyeIris: [468, 469, 470, 471, 472], // MediaPipe iris landmarks
    rightEyeIris: [473, 474, 475, 476, 477],
    
    // Eye contours for precise masking
    leftEyeContour: [33, 7, 163, 144, 145, 153, 154, 155, 133, 173, 157, 158, 159, 160, 161, 246],
    rightEyeContour: [362, 382, 381, 380, 374, 373, 390, 249, 263, 466, 388, 387, 386, 385, 384, 398],
    
    // Mouth interior (beyond lips)
    mouthInterior: [78, 95, 88, 178, 87, 14, 317, 402, 318, 324, 308],
    
    // Lip contours for precise boundary detection
    upperLip: [61, 84, 17, 314, 405, 320, 307, 375, 321, 308, 324, 318],
    lowerLip: [78, 95, 88, 178, 87, 14, 317, 402, 318, 324, 308, 415, 310, 311, 312, 13, 82, 81, 80, 78],
    outerLipContour: [61, 146, 91, 181, 84, 17, 314, 405, 320, 307, 375, 321, 308, 324, 318, 402, 317, 14, 87, 178, 88, 95]
  }
};

// Global variables
let app, videoTexture, overlayTexture, morphContainer;
let faceMesh, camera;
let smoothLandmarks = null;
let overlayLandmarks = null;
let isInitialized = false;
let meshGraphics, landmarkGraphics;
let currentTriangulation = null;

// DOM elements
const videoEl = document.getElementById('video');
const trackCanvas = document.getElementById('track');
const trackCtx = trackCanvas.getContext('2d');
const debugEl = document.getElementById('debug');
const pixiContainer = document.getElementById('pixiContainer');

// Control elements
const morphStrengthSlider = document.getElementById('morphStrength');
const meshDensitySlider = document.getElementById('meshDensity');
const smoothingSlider = document.getElementById('smoothing');
const faceMaskCheckbox = document.getElementById('faceMask');
const wireframeCheckbox = document.getElementById('showWireframe');
const landmarksCheckbox = document.getElementById('showLandmarks');
const imageUpload = document.getElementById('imageUpload');
const useDefaultBtn = document.getElementById('useDefaultImage');

// Value display elements
const morphValue = document.getElementById('morphValue');
const densityValue = document.getElementById('densityValue');
const smoothValue = document.getElementById('smoothValue');

// FPS tracking
let lastFrameTime = performance.now();
let fpsEMA = 0;

// Initialize PixiJS application
function initPixiJS() {
  app = new PIXI.Application({
    width: CONFIG.canvasSize.w,
    height: CONFIG.canvasSize.h,
    backgroundColor: 0x000000,
    antialias: true,
    resolution: window.devicePixelRatio || 1,
    autoDensity: true
  });
  
  pixiContainer.appendChild(app.view);
  
  // Create containers for different layers
  morphContainer = new PIXI.Container();
  app.stage.addChild(morphContainer);
  
  // Create graphics objects for debug rendering
  meshGraphics = new PIXI.Graphics();
  landmarkGraphics = new PIXI.Graphics();
  
  app.stage.addChild(meshGraphics);
  app.stage.addChild(landmarkGraphics);
  
  console.log('PixiJS initialized');
}

// Load default overlay image
async function loadDefaultOverlay() {
  try {
    // First try to load the image directly
    const img = new Image();
    img.crossOrigin = 'anonymous';
    
    await new Promise((resolve, reject) => {
      img.onload = resolve;
      img.onerror = reject;
      img.src = CONFIG.defaultOverlayImage;
    });
    
    overlayTexture = PIXI.Texture.from(img);
    
    // Detect landmarks on the overlay image
    await detectOverlayLandmarks();
    
    console.log('Default overlay loaded successfully');
  } catch (error) {
    console.warn('Could not load default overlay, using fallback:', error);
    createFallbackOverlay();
  }
}

// Create a simple fallback overlay if image loading fails
function createFallbackOverlay() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  
  // Create a simple gradient face
  const gradient = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
  gradient.addColorStop(0, '#ffddaa');
  gradient.addColorStop(1, '#cc8866');
  
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 256, 256);
  
  overlayTexture = PIXI.Texture.from(canvas);
}

// Detect landmarks on overlay image using MediaPipe
async function detectOverlayLandmarks() {
  if (!overlayTexture) return;
  
  return new Promise((resolve) => {
    const mesh = new FaceMesh({
      locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/face_mesh/${file}`
    });
    
    mesh.setOptions({
      maxNumFaces: 1,
      refineLandmarks: true,
      minDetectionConfidence: 0.5,
      minTrackingConfidence: 0.5
    });
    
    mesh.onResults((results) => {
      if (results.multiFaceLandmarks && results.multiFaceLandmarks.length > 0) {
        overlayLandmarks = results.multiFaceLandmarks[0];
        
        // Add boundary points to real landmarks for complete coverage
        addBoundaryPointsToLandmarks();
        
        createTriangulation();
        console.log('Overlay landmarks detected:', overlayLandmarks.length);
      } else {
        console.warn('No face detected in overlay image, using fallback landmarks');
        createFallbackLandmarks();
      }
      mesh.close();
      resolve();
    });
    
    // Create canvas from texture to send to MediaPipe
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    
    // Set canvas size based on texture
    canvas.width = overlayTexture.baseTexture.width || 256;
    canvas.height = overlayTexture.baseTexture.height || 256;
    
    try {
      // Get image source from texture
      const source = overlayTexture.baseTexture.resource?.source;
      if (source) {
        ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
        mesh.send({ image: canvas });
      } else {
        // Fallback: create a simple face pattern
        createFallbackLandmarks();
        resolve();
      }
    } catch (error) {
      console.warn('Error processing overlay image:', error);
      createFallbackLandmarks();
      resolve();
    }
  });
}

// Add boundary points to existing landmarks to prevent edge gaps
function addBoundaryPointsToLandmarks() {
  if (!overlayLandmarks) return;
  
  // Add edge points to ensure complete coverage
  const boundaryPoints = [
    { x: 0, y: 0, z: 0 },     // Top-left corner
    { x: 1, y: 0, z: 0 },     // Top-right corner
    { x: 0, y: 1, z: 0 },     // Bottom-left corner
    { x: 1, y: 1, z: 0 },     // Bottom-right corner
    { x: 0.5, y: 0, z: 0 },   // Top center
    { x: 0.5, y: 1, z: 0 },   // Bottom center
    { x: 0, y: 0.5, z: 0 },   // Left center
    { x: 1, y: 0.5, z: 0 }    // Right center
  ];
  
  // Add boundary points to the existing landmarks
  overlayLandmarks = [...overlayLandmarks, ...boundaryPoints];
  console.log('Added boundary points for complete coverage');
}

// Create Delaunay triangulation from landmarks - using only face landmarks for complete coverage
function createTriangulation() {
  if (!overlayLandmarks) return;
  
  // Use only the original landmark points for a clean triangulation
  const points = overlayLandmarks.map(p => [p.x, p.y]);
  currentTriangulation = d3.Delaunay.from(points);
  console.log('Triangulation created with', currentTriangulation.triangles.length / 3, 'triangles using face landmarks only');
}

// Create fallback landmarks when face detection fails - COMPLETE FACE COVERAGE
function createFallbackLandmarks() {
  // Create a comprehensive 468-point face mesh pattern
  overlayLandmarks = [];
  
  // Generate a face with all key features properly covered
  const centerX = 0.5;
  const centerY = 0.5;
  const faceWidth = 0.35;  
  const faceHeight = 0.45; 
  
  // Create comprehensive face landmark positions
  for (let i = 0; i < 468; i++) {
    let x, y;
    
    if (i < 17) {
      // Face contour - ensure good perimeter coverage
      const angle = (i / 16) * 2 * Math.PI;
      x = centerX + Math.cos(angle) * faceWidth;
      y = centerY + Math.sin(angle) * faceHeight;
    } else if (i < 33) {
      // Right eyebrow region
      const t = (i - 17) / 15;
      x = centerX + (t - 0.5) * 0.2 + 0.12;
      y = centerY - 0.18;
    } else if (i < 49) {
      // Left eyebrow region
      const t = (i - 33) / 15;
      x = centerX + (t - 0.5) * 0.2 - 0.12;
      y = centerY - 0.18;
    } else if (i < 68) {
      // Nose bridge and tip area - CRITICAL FOR NO GAPS
      const t = (i - 49) / 18;
      x = centerX + (Math.random() - 0.5) * 0.08; // Small spread around nose
      y = centerY - 0.05 + t * 0.15; // Nose length
    } else if (i < 108) {
      // Eye regions - LEFT EYE including pupil area
      const t = (i - 68) / 39;
      const angle = t * 2 * Math.PI;
      const eyeCenterX = centerX - 0.12;
      const eyeCenterY = centerY - 0.05;
      x = eyeCenterX + Math.cos(angle) * 0.04;
      y = eyeCenterY + Math.sin(angle) * 0.025;
    } else if (i < 148) {
      // Eye regions - RIGHT EYE including pupil area
      const t = (i - 108) / 39;
      const angle = t * 2 * Math.PI;
      const eyeCenterX = centerX + 0.12;
      const eyeCenterY = centerY - 0.05;
      x = eyeCenterX + Math.cos(angle) * 0.04;
      y = eyeCenterY + Math.sin(angle) * 0.025;
    } else if (i < 208) {
      // Mouth region - CRITICAL FOR NO GAPS
      const t = (i - 148) / 59;
      const angle = t * 2 * Math.PI;
      const mouthCenterX = centerX;
      const mouthCenterY = centerY + 0.15;
      // Create dense coverage around mouth including interior
      x = mouthCenterX + Math.cos(angle) * (0.08 + 0.03 * Math.random());
      y = mouthCenterY + Math.sin(angle) * (0.04 + 0.02 * Math.random());
    } else {
      // Fill remaining points densely across the face
      const angle = (i / 468) * 4 * Math.PI; // More rotations for denser coverage
      const radius = 0.1 + 0.25 * Math.random(); // Variable radius
      x = centerX + Math.cos(angle) * radius * faceWidth;
      y = centerY + Math.sin(angle) * radius * faceHeight;
      
      // Ensure all points stay within reasonable bounds
      x = Math.max(0.1, Math.min(0.9, x));
      y = Math.max(0.1, Math.min(0.9, y));
    }
    
    overlayLandmarks.push({ x, y, z: 0 });
  }
  
  createTriangulation();
  console.log('Comprehensive fallback landmarks created with dense nose/mouth/eye coverage');
}

// Initialize MediaPipe Face Mesh
function initMediaPipe() {
  faceMesh = new FaceMesh({
    locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/face_mesh/${file}`
  });
  
  faceMesh.setOptions({
    maxNumFaces: 1,
    refineLandmarks: true,
    minDetectionConfidence: 0.5,
    minTrackingConfidence: 0.5
  });
  
  faceMesh.onResults(onFaceMeshResults);
  console.log('MediaPipe Face Mesh initialized');
}

// Initialize camera
async function initCamera() {
  camera = new Camera(videoEl, {
    onFrame: async () => {
      if (faceMesh) {
        await faceMesh.send({ image: videoEl });
      }
    },
    width: CONFIG.canvasSize.w,
    height: CONFIG.canvasSize.h
  });
  
  await camera.start();
  console.log('Camera initialized');
}

// Smoothing utility
function smoothLandmarks(current, previous, alpha) {
  if (!previous) return current.map(p => ({ ...p }));
  
  return current.map((curr, i) => {
    const prev = previous[i];
    return {
      x: prev.x + (curr.x - prev.x) * (1 - alpha),
      y: prev.y + (curr.y - prev.y) * (1 - alpha),
      z: prev.z + (curr.z - prev.z) * (1 - alpha)
    };
  });
}

// Handle MediaPipe results
function onFaceMeshResults(results) {
  updateFPS();
  
  // Draw video feed on tracking canvas
  trackCtx.clearRect(0, 0, trackCanvas.width, trackCanvas.height);
  trackCtx.drawImage(results.image, 0, 0, trackCanvas.width, trackCanvas.height);
  
  if (results.multiFaceLandmarks && results.multiFaceLandmarks.length > 0) {
    const landmarks = results.multiFaceLandmarks[0];
    smoothLandmarks = smoothLandmarks(landmarks, smoothLandmarks, CONFIG.smoothing);
    
    // Draw landmarks on tracking canvas if enabled
    if (CONFIG.showLandmarks) {
      drawLandmarksOnCanvas(smoothLandmarks);
    }
    
    // Update PixiJS morphing
    updatePixiMorph(smoothLandmarks, results.image);
  }
  
  debugEl.textContent = `FPS: ${fpsEMA.toFixed(1)} | Landmarks: ${smoothLandmarks ? smoothLandmarks.length : 0}`;
}

// Draw landmarks on tracking canvas
function drawLandmarksOnCanvas(landmarks) {
  trackCtx.save();
  trackCtx.fillStyle = '#00ff88';
  
  landmarks.forEach(point => {
    const x = point.x * trackCanvas.width;
    const y = point.y * trackCanvas.height;
    trackCtx.beginPath();
    trackCtx.arc(x, y, 2, 0, Math.PI * 2);
    trackCtx.fill();
  });
  
  trackCtx.restore();
}

// Update PixiJS morphing - COMPLETE FACE COVERAGE STRATEGY
function updatePixiMorph(landmarks, videoFrame) {
  if (!overlayTexture || !overlayLandmarks || !currentTriangulation) {
    return;
  }
  
  // Clear previous graphics
  meshGraphics.clear();
  landmarkGraphics.clear();
  morphContainer.removeChildren();
  
  // Create video texture if not exists
  if (!videoTexture) {
    const canvas = document.createElement('canvas');
    canvas.width = CONFIG.canvasSize.w;
    canvas.height = CONFIG.canvasSize.h;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(videoFrame, 0, 0, canvas.width, canvas.height);
    videoTexture = PIXI.Texture.from(canvas);
  } else {
    // Update video texture
    const canvas = document.createElement('canvas');
    canvas.width = CONFIG.canvasSize.w;
    canvas.height = CONFIG.canvasSize.h;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(videoFrame, 0, 0, canvas.width, canvas.height);
    videoTexture.baseTexture.resource.source = canvas;
    videoTexture.baseTexture.update();
  }
  
  // Create background video sprite - ALWAYS SHOW VIDEO FIRST
  const videoSprite = new PIXI.Sprite(videoTexture);
  morphContainer.addChild(videoSprite);
  
  // Create a full-screen overlay with alpha blending as backup
  const overlaySprite = new PIXI.Sprite(overlayTexture);
  overlaySprite.width = CONFIG.canvasSize.w;
  overlaySprite.height = CONFIG.canvasSize.h;
  overlaySprite.alpha = CONFIG.morphStrength * 0.3; // Lower alpha for background
  overlaySprite.blendMode = PIXI.BLEND_MODES.OVERLAY;
  morphContainer.addChild(overlaySprite);
  
  // Perform morphing using triangulation on top
  morphFaceWithTriangulation(landmarks);
  
  // Draw debug information
  if (CONFIG.showWireframe) {
    drawWireframe(landmarks);
  }
  
  if (CONFIG.showLandmarks) {
    drawLandmarksPixi(landmarks);
  }
}

// Morph face using triangulation - COMPLETE COVERAGE WITH FALLBACK STRATEGY
function morphFaceWithTriangulation(landmarks) {
  const triangles = currentTriangulation.triangles;
  const sourcePoints = overlayLandmarks;
  let targetPoints = landmarks;
  
  // Handle landmark count mismatch by adding boundary points to live landmarks
  if (sourcePoints.length !== targetPoints.length) {
    console.log('Landmark count mismatch, adding boundary points to live landmarks');
    const boundaryPoints = [
      { x: 0, y: 0, z: 0 },     // Top-left corner
      { x: 1, y: 0, z: 0 },     // Top-right corner
      { x: 0, y: 1, z: 0 },     // Bottom-left corner
      { x: 1, y: 1, z: 0 },     // Bottom-right corner
      { x: 0.5, y: 0, z: 0 },   // Top center
      { x: 0.5, y: 1, z: 0 },   // Bottom center
      { x: 0, y: 0.5, z: 0 },   // Left center
      { x: 1, y: 0.5, z: 0 }    // Right center
    ];
    targetPoints = [...landmarks, ...boundaryPoints];
  }
  
  // Final safety check
  if (!sourcePoints || !targetPoints) {
    console.warn('Missing landmark data, skipping morphing');
    return;
  }
  
  // Render ALL triangles for complete face coverage - ABSOLUTELY NO EXCLUSIONS
  for (let i = 0; i < triangles.length; i += 3) {
    const i0 = triangles[i];
    const i1 = triangles[i + 1];
    const i2 = triangles[i + 2];
    
    // Ensure triangle indices are within bounds for both source and target
    const maxSourceIndex = sourcePoints.length - 1;
    const maxTargetIndex = targetPoints.length - 1;
    
    if (i0 > maxSourceIndex || i1 > maxSourceIndex || i2 > maxSourceIndex ||
        i0 > maxTargetIndex || i1 > maxTargetIndex || i2 > maxTargetIndex) {
      continue; // Skip triangles with out-of-bounds indices
    }
    
    // Source triangle (overlay image)
    const src0 = sourcePoints[i0];
    const src1 = sourcePoints[i1];
    const src2 = sourcePoints[i2];
    
    // Target triangle (live face)
    const tgt0 = targetPoints[i0];
    const tgt1 = targetPoints[i1];
    const tgt2 = targetPoints[i2];
    
    // Skip only if points are completely invalid
    if (!src0 || !src1 || !src2 || !tgt0 || !tgt1 || !tgt2) continue;
    
    const currentTriangle = [tgt0, tgt1, tgt2];
    
    // RENDER EVERY SINGLE TRIANGLE - NO HOLE LOGIC, NO EXCLUSIONS, NO AREA CHECKS
    // This ensures complete face coverage including nose, mouth, and eye areas
    
    // Create morphed triangle
    createMorphedTriangle(
      [src0, src1, src2],
      currentTriangle
    );
  }
}

// Check if triangle centroid is inside face hull (updated to work with new structure)
function isTriangleInHull(triangle, hull) {
  // Calculate triangle centroid
  const centroid = {
    x: (triangle[0].x + triangle[1].x + triangle[2].x) / 3 * CONFIG.canvasSize.w,
    y: (triangle[0].y + triangle[1].y + triangle[2].y) / 3 * CONFIG.canvasSize.h
  };
  
  // Point-in-polygon test
  let inside = false;
  let j = hull.length - 1;
  
  for (let i = 0; i < hull.length; i++) {
    if (((hull[i].y > centroid.y) !== (hull[j].y > centroid.y)) &&
        (centroid.x < (hull[j].x - hull[i].x) * (centroid.y - hull[i].y) / (hull[j].y - hull[i].y) + hull[i].x)) {
      inside = !inside;
    }
    j = i;
  }
  
  return inside;
}

// Compute convex hull of face landmarks
function computeFaceHull(landmarks) {
  const points = landmarks.map(p => ({
    x: p.x * CONFIG.canvasSize.w,
    y: p.y * CONFIG.canvasSize.h
  }));
  
  // Simple gift wrapping algorithm
  let leftmost = 0;
  for (let i = 1; i < points.length; i++) {
    if (points[i].x < points[leftmost].x) leftmost = i;
  }
  
  const hull = [];
  let p = leftmost;
  
  do {
    hull.push(points[p]);
    let q = (p + 1) % points.length;
    
    for (let r = 0; r < points.length; r++) {
      const cross = (points[q].x - points[p].x) * (points[r].y - points[p].y) -
                   (points[q].y - points[p].y) * (points[r].x - points[p].x);
      if (cross < 0) q = r;
    }
    
    p = q;
  } while (p !== leftmost && hull.length < 800);
  
  return hull;
}

// Get precise eye regions for cutout (iris + pupil areas)
function getEyeRegions(landmarks) {
  const regions = [];
  
  // Left eye region
  const leftEyePoints = CONFIG.landmarks.leftEyeContour.map(idx => {
    if (landmarks[idx]) {
      return {
        x: landmarks[idx].x * CONFIG.canvasSize.w,
        y: landmarks[idx].y * CONFIG.canvasSize.h
      };
    }
    return null;
  }).filter(p => p !== null);
  
  if (leftEyePoints.length > 0) {
    // Calculate eye center and create precise circular region for iris/pupil
    const leftEyeCenter = {
      x: leftEyePoints.reduce((sum, p) => sum + p.x, 0) / leftEyePoints.length,
      y: leftEyePoints.reduce((sum, p) => sum + p.y, 0) / leftEyePoints.length
    };
    
    // Calculate eye width and height for precise sizing
    const eyeWidth = Math.max(...leftEyePoints.map(p => p.x)) - Math.min(...leftEyePoints.map(p => p.x));
    const eyeHeight = Math.max(...leftEyePoints.map(p => p.y)) - Math.min(...leftEyePoints.map(p => p.y));
    
    regions.push({
      type: 'eye',
      center: leftEyeCenter,
      radiusX: eyeWidth * CONFIG.eyeCutoutSettings.radiusScaleX, // Configurable iris + pupil area
      radiusY: eyeHeight * CONFIG.eyeCutoutSettings.radiusScaleY, // Configurable vertical scale
      contour: leftEyePoints
    });
  }
  
  // Right eye region
  const rightEyePoints = CONFIG.landmarks.rightEyeContour.map(idx => {
    if (landmarks[idx]) {
      return {
        x: landmarks[idx].x * CONFIG.canvasSize.w,
        y: landmarks[idx].y * CONFIG.canvasSize.h
      };
    }
    return null;
  }).filter(p => p !== null);
  
  if (rightEyePoints.length > 0) {
    const rightEyeCenter = {
      x: rightEyePoints.reduce((sum, p) => sum + p.x, 0) / rightEyePoints.length,
      y: rightEyePoints.reduce((sum, p) => sum + p.y, 0) / rightEyePoints.length
    };
    
    const eyeWidth = Math.max(...rightEyePoints.map(p => p.x)) - Math.min(...rightEyePoints.map(p => p.x));
    const eyeHeight = Math.max(...rightEyePoints.map(p => p.y)) - Math.min(...rightEyePoints.map(p => p.y));
    
    regions.push({
      type: 'eye',
      center: rightEyeCenter,
      radiusX: eyeWidth * CONFIG.eyeCutoutSettings.radiusScaleX,
      radiusY: eyeHeight * CONFIG.eyeCutoutSettings.radiusScaleY,
      contour: rightEyePoints
    });
  }
  
  return regions;
}

// Get precise mouth interior region (beyond lips)
function getMouthInteriorRegion(landmarks) {
  // Get outer lip contour for boundary
  const outerLipPoints = CONFIG.landmarks.outerLipContour.map(idx => {
    if (landmarks[idx]) {
      return {
        x: landmarks[idx].x * CONFIG.canvasSize.w,
        y: landmarks[idx].y * CONFIG.canvasSize.h
      };
    }
    return null;
  }).filter(p => p !== null);
  
  // Get inner mouth points
  const innerMouthPoints = CONFIG.landmarks.mouthInterior.map(idx => {
    if (landmarks[idx]) {
      return {
        x: landmarks[idx].x * CONFIG.canvasSize.w,
        y: landmarks[idx].y * CONFIG.canvasSize.h
      };
    }
    return null;
  }).filter(p => p !== null);
  
  if (outerLipPoints.length === 0) return null;
  
  // Create a region that represents the mouth opening (beyond lips)
  const mouthCenter = {
    x: outerLipPoints.reduce((sum, p) => sum + p.x, 0) / outerLipPoints.length,
    y: outerLipPoints.reduce((sum, p) => sum + p.y, 0) / outerLipPoints.length
  };
  
  // Calculate mouth dimensions
  const mouthWidth = Math.max(...outerLipPoints.map(p => p.x)) - Math.min(...outerLipPoints.map(p => p.x));
  const mouthHeight = Math.max(...outerLipPoints.map(p => p.y)) - Math.min(...outerLipPoints.map(p => p.y));
  
  return {
    type: 'mouth',
    center: mouthCenter,
    contour: outerLipPoints,
    innerPoints: innerMouthPoints,
    width: mouthWidth,
    height: mouthHeight,
    // Create interior region (scaled down from lip boundary using configurable settings)
    interiorContour: outerLipPoints.map(p => ({
      x: mouthCenter.x + (p.x - mouthCenter.x) * CONFIG.mouthCutoutSettings.interiorScale,
      y: mouthCenter.y + (p.y - mouthCenter.y) * CONFIG.mouthCutoutSettings.verticalScale
    }))
  };
}

// Check if point is inside eye region (iris/pupil area)
function isPointInEyeRegion(point, eyeRegion) {
  const dx = point.x - eyeRegion.center.x;
  const dy = point.y - eyeRegion.center.y;
  
  // Elliptical region check for precise iris/pupil area
  const normalizedDistance = (dx * dx) / (eyeRegion.radiusX * eyeRegion.radiusX) + 
                            (dy * dy) / (eyeRegion.radiusY * eyeRegion.radiusY);
  
  return normalizedDistance <= 1.0;
}

// Check if point is inside mouth interior region
function isPointInMouthInterior(point, mouthRegion) {
  if (!mouthRegion) return false;
  
  // Point-in-polygon test for interior mouth region
  const contour = mouthRegion.interiorContour;
  let inside = false;
  let j = contour.length - 1;
  
  for (let i = 0; i < contour.length; i++) {
    if (((contour[i].y > point.y) !== (contour[j].y > point.y)) &&
        (point.x < (contour[j].x - contour[i].x) * (point.y - contour[i].y) / (contour[j].y - contour[i].y) + contour[i].x)) {
      inside = !inside;
    }
    j = i;
  }
  
  return inside;
}

// Check if triangle should be excluded - NO CUTOUTS (complete face overlay)
function shouldExcludeTriangle(triangle, landmarks) {
  // No exclusions - allow all triangles to be rendered
  // This creates a complete face overlay with no holes
  return false;
}

// Create a morphed triangle using PixiJS - ABSOLUTELY NO FILTERING, RENDER EVERYTHING
function createMorphedTriangle(sourceTriangle, targetTriangle) {
  // Calculate target positions in screen space
  const target0 = {
    x: targetTriangle[0].x * CONFIG.canvasSize.w,
    y: targetTriangle[0].y * CONFIG.canvasSize.h
  };
  const target1 = {
    x: targetTriangle[1].x * CONFIG.canvasSize.w,
    y: targetTriangle[1].y * CONFIG.canvasSize.h
  };
  const target2 = {
    x: targetTriangle[2].x * CONFIG.canvasSize.w,
    y: targetTriangle[2].y * CONFIG.canvasSize.h
  };
  
  // NO AREA CHECKING - RENDER ALL TRIANGLES INCLUDING TINY ONES
  // This ensures absolutely no gaps anywhere
  
  // Calculate source UV coordinates
  const source0 = {
    x: sourceTriangle[0].x,
    y: sourceTriangle[0].y
  };
  const source1 = {
    x: sourceTriangle[1].x,
    y: sourceTriangle[1].y
  };
  const source2 = {
    x: sourceTriangle[2].x,
    y: sourceTriangle[2].y
  };
  
  // Create triangle mesh with proper texture coordinates
  const vertices = new Float32Array([
    target0.x, target0.y,
    target1.x, target1.y,
    target2.x, target2.y
  ]);
  
  const uvs = new Float32Array([
    source0.x, source0.y,
    source1.x, source1.y,
    source2.x, source2.y
  ]);
  
  const indices = new Uint16Array([0, 1, 2]);
  
  const geometry = new PIXI.Geometry()
    .addAttribute('aVertexPosition', vertices, 2)
    .addAttribute('aTextureCoord', uvs, 2)
    .addIndex(indices);
  
  const material = new PIXI.MeshMaterial(overlayTexture);
  material.alpha = CONFIG.morphStrength;
  material.tint = 0xffffff;
  
  const mesh = new PIXI.Mesh(geometry, material);
  
  // Apply blending for smooth overlay
  mesh.blendMode = PIXI.BLEND_MODES.NORMAL;
  
  morphContainer.addChild(mesh);
}

// Draw wireframe for debugging
function drawWireframe(landmarks) {
  if (!currentTriangulation) return;
  
  meshGraphics.lineStyle(1, 0x00ff88, 0.3);
  
  const triangles = currentTriangulation.triangles;
  
  for (let i = 0; i < triangles.length; i += 3) {
    const i0 = triangles[i];
    const i1 = triangles[i + 1];
    const i2 = triangles[i + 2];
    
    const p0 = landmarks[i0];
    const p1 = landmarks[i1];
    const p2 = landmarks[i2];
    
    if (!p0 || !p1 || !p2) continue;
    
    const x0 = p0.x * CONFIG.canvasSize.w;
    const y0 = p0.y * CONFIG.canvasSize.h;
    const x1 = p1.x * CONFIG.canvasSize.w;
    const y1 = p1.y * CONFIG.canvasSize.h;
    const x2 = p2.x * CONFIG.canvasSize.w;
    const y2 = p2.y * CONFIG.canvasSize.h;
    
    meshGraphics.moveTo(x0, y0);
    meshGraphics.lineTo(x1, y1);
    meshGraphics.lineTo(x2, y2);
    meshGraphics.lineTo(x0, y0);
  }
  
  // No cutout regions to draw - complete face overlay with NO HOLES
}

// Draw landmarks in PixiJS
function drawLandmarksPixi(landmarks) {
  landmarkGraphics.beginFill(0xff0088, 0.8);
  
  landmarks.forEach(point => {
    const x = point.x * CONFIG.canvasSize.w;
    const y = point.y * CONFIG.canvasSize.h;
    landmarkGraphics.drawCircle(x, y, 2);
  });
  
  landmarkGraphics.endFill();
}

// Update FPS counter
function updateFPS() {
  const now = performance.now();
  const dt = now - lastFrameTime;
  lastFrameTime = now;
  const instFPS = 1000 / dt;
  fpsEMA = fpsEMA ? fpsEMA * 0.9 + instFPS * 0.1 : instFPS;
}

// Handle image upload
function handleImageUpload(event) {
  const file = event.target.files[0];
  if (!file) return;
  
  const reader = new FileReader();
  reader.onload = async (e) => {
    try {
      overlayTexture = await PIXI.Assets.load(e.target.result);
      await detectOverlayLandmarks();
      console.log('Custom overlay loaded');
    } catch (error) {
      console.error('Error loading custom overlay:', error);
    }
  };
  reader.readAsDataURL(file);
}

// Setup event listeners
function setupEventListeners() {
  // Sliders
  morphStrengthSlider.addEventListener('input', (e) => {
    CONFIG.morphStrength = parseFloat(e.target.value);
    morphValue.textContent = CONFIG.morphStrength.toFixed(2);
  });
  
  meshDensitySlider.addEventListener('input', (e) => {
    CONFIG.meshDensity = parseInt(e.target.value);
    densityValue.textContent = CONFIG.meshDensity;
  });
  
  smoothingSlider.addEventListener('input', (e) => {
    CONFIG.smoothing = parseFloat(e.target.value);
    smoothValue.textContent = CONFIG.smoothing.toFixed(2);
  });
  
  // Checkboxes
  faceMaskCheckbox.addEventListener('change', (e) => {
    CONFIG.faceMaskOnly = e.target.checked;
  });
  
  wireframeCheckbox.addEventListener('change', (e) => {
    CONFIG.showWireframe = e.target.checked;
  });
  
  landmarksCheckbox.addEventListener('change', (e) => {
    CONFIG.showLandmarks = e.target.checked;
  });
  
  // File upload
  imageUpload.addEventListener('change', handleImageUpload);
  
  // Default image button
  useDefaultBtn.addEventListener('click', loadDefaultOverlay);
}

// Main initialization function
async function init() {
  try {
    console.log('Initializing application...');
    
    // Setup DOM event listeners
    setupEventListeners();
    
    // Initialize PixiJS
    initPixiJS();
    
    // Initialize MediaPipe
    initMediaPipe();
    
    // Load default overlay
    await loadDefaultOverlay();
    
    // Initialize camera (this should be last)
    await initCamera();
    
    isInitialized = true;
    console.log('Application initialized successfully');
    
  } catch (error) {
    console.error('Initialization failed:', error);
    debugEl.textContent = 'Initialization failed: ' + error.message;
  }
}

// Start the application
init();
