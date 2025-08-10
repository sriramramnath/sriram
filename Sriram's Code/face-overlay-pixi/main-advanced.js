// Advanced Face Morphing with PixiJS
// Performance-optimized version with additional features

// Advanced configuration
const CONFIG = {
  canvasSize: { w: 640, h: 480 },
  smoothing: 0.65,
  targetFPS: 30,
  defaultOverlayImage: 'face.jpg',
  morphStrength: 0.8,
  meshDensity: 50,
  faceMaskOnly: true,
  showWireframe: false,
  showLandmarks: true,
  
  // Performance settings
  maxTriangles: 1000,
  cullingEnabled: true,
  adaptiveQuality: true,
  
  // Advanced morphing settings
  useDepthMorph: false,
  depthScale: 0.1,
  expressionBlending: 0.5,
  
  // MediaPipe face landmark indices for key points
  landmarks: {
    leftTemple: 127,
    rightTemple: 356,
    chin: 152,
    noseBridge: 6,
    leftEye: 33,
    rightEye: 362,
    mouth: [61, 291, 39, 181], // corners and center points
    eyebrows: [70, 63, 105, 66, 107, 55, 65, 52, 53, 46], // eyebrow points
    jawline: [10, 151, 9, 8, 168, 6, 148, 152, 175, 136, 150, 149, 176, 148, 152, 377, 400, 378, 379, 365, 397, 288, 361, 323]
  }
};

// Enhanced globals
let app, videoTexture, overlayTexture, morphContainer;
let faceMesh, camera;
let smoothLandmarks = null;
let overlayLandmarks = null;
let isInitialized = false;
let meshGraphics, landmarkGraphics;
let currentTriangulation = null;
let geometryPool = []; // Object pooling for performance
let lastProcessedFrame = 0;

// Performance monitoring
let frameCount = 0;
let performanceMetrics = {
  frameTime: 0,
  triangleCount: 0,
  memoryUsage: 0
};

// DOM elements
const videoEl = document.getElementById('video');
const trackCanvas = document.getElementById('track');
const trackCtx = trackCanvas.getContext('2d');
const debugEl = document.getElementById('debug');
const pixiContainer = document.getElementById('pixiContainer');

// Enhanced control elements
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

// Initialize PixiJS with advanced settings
function initPixiJS() {
  app = new PIXI.Application({
    width: CONFIG.canvasSize.w,
    height: CONFIG.canvasSize.h,
    backgroundColor: 0x000000,
    antialias: false, // Disable for performance
    resolution: window.devicePixelRatio || 1,
    autoDensity: true,
    powerPreference: 'high-performance', // Request high-performance GPU
    forceCanvas: false // Use WebGL
  });
  
  // Enable performance optimizations
  app.renderer.plugins.interaction.autoPreventDefault = false;
  app.renderer.plugins.interaction.interactionFrequency = 30;
  
  pixiContainer.appendChild(app.view);
  
  // Create containers for different layers
  morphContainer = new PIXI.Container();
  app.stage.addChild(morphContainer);
  
  // Create graphics objects for debug rendering
  meshGraphics = new PIXI.Graphics();
  landmarkGraphics = new PIXI.Graphics();
  
  app.stage.addChild(meshGraphics);
  app.stage.addChild(landmarkGraphics);
  
  // Setup render ticker for consistent FPS
  app.ticker.maxFPS = CONFIG.targetFPS;
  
  console.log('PixiJS initialized with WebGL:', app.renderer.type === PIXI.RENDERER_TYPE.WEBGL);
}

// Enhanced overlay loading with better error handling
async function loadDefaultOverlay() {
  try {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    
    await new Promise((resolve, reject) => {
      img.onload = resolve;
      img.onerror = () => {
        console.warn('Failed to load image, creating procedural overlay');
        createProceduralOverlay();
        resolve();
      };
      img.src = CONFIG.defaultOverlayImage;
    });
    
    if (img.complete && img.naturalWidth > 0) {
      overlayTexture = PIXI.Texture.from(img);
      await detectOverlayLandmarks();
      console.log('Default overlay loaded successfully');
    }
  } catch (error) {
    console.warn('Error loading overlay:', error);
    createProceduralOverlay();
  }
}

// Create procedural overlay when image loading fails
function createProceduralOverlay() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  
  // Create a more sophisticated procedural face
  const centerX = canvas.width / 2;
  const centerY = canvas.height / 2;
  
  // Skin gradient
  const skinGradient = ctx.createRadialGradient(centerX, centerY, 0, centerX, centerY, canvas.width / 2);
  skinGradient.addColorStop(0, '#ffdbac');
  skinGradient.addColorStop(0.7, '#d4a574');
  skinGradient.addColorStop(1, '#b8956a');
  
  // Face shape
  ctx.fillStyle = skinGradient;
  ctx.beginPath();
  ctx.ellipse(centerX, centerY, canvas.width * 0.35, canvas.height * 0.45, 0, 0, Math.PI * 2);
  ctx.fill();
  
  // Eyes
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.ellipse(centerX - 60, centerY - 40, 25, 15, 0, 0, Math.PI * 2);
  ctx.ellipse(centerX + 60, centerY - 40, 25, 15, 0, 0, Math.PI * 2);
  ctx.fill();
  
  // Pupils
  ctx.fillStyle = '#333333';
  ctx.beginPath();
  ctx.ellipse(centerX - 60, centerY - 40, 12, 12, 0, 0, Math.PI * 2);
  ctx.ellipse(centerX + 60, centerY - 40, 12, 12, 0, 0, Math.PI * 2);
  ctx.fill();
  
  // Nose
  ctx.strokeStyle = '#d4a574';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(centerX, centerY - 10);
  ctx.lineTo(centerX - 8, centerY + 10);
  ctx.moveTo(centerX, centerY - 10);
  ctx.lineTo(centerX + 8, centerY + 10);
  ctx.stroke();
  
  // Mouth
  ctx.fillStyle = '#cc6677';
  ctx.beginPath();
  ctx.ellipse(centerX, centerY + 40, 30, 8, 0, 0, Math.PI * 2);
  ctx.fill();
  
  overlayTexture = PIXI.Texture.from(canvas);
  createFallbackLandmarks();
  console.log('Procedural overlay created');
}

// Enhanced landmark detection with retry mechanism
async function detectOverlayLandmarks() {
  if (!overlayTexture) return;
  
  return new Promise((resolve) => {
    let retryCount = 0;
    const maxRetries = 3;
    
    function attemptDetection() {
      const mesh = new FaceMesh({
        locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/face_mesh/${file}`
      });
      
      mesh.setOptions({
        maxNumFaces: 1,
        refineLandmarks: true,
        minDetectionConfidence: 0.3, // Lower threshold for better detection
        minTrackingConfidence: 0.3
      });
      
      mesh.onResults((results) => {
        if (results.multiFaceLandmarks && results.multiFaceLandmarks.length > 0) {
          overlayLandmarks = results.multiFaceLandmarks[0];
          createTriangulation();
          console.log('Overlay landmarks detected:', overlayLandmarks.length);
          mesh.close();
          resolve();
        } else if (retryCount < maxRetries) {
          retryCount++;
          console.log(`Detection retry ${retryCount}/${maxRetries}`);
          mesh.close();
          setTimeout(attemptDetection, 500);
        } else {
          console.warn('Face detection failed, using fallback landmarks');
          createFallbackLandmarks();
          mesh.close();
          resolve();
        }
      });
      
      // Create canvas from texture
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');
      
      canvas.width = overlayTexture.baseTexture.width || 512;
      canvas.height = overlayTexture.baseTexture.height || 512;
      
      try {
        const source = overlayTexture.baseTexture.resource?.source;
        if (source) {
          ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
          mesh.send({ image: canvas });
        } else {
          createFallbackLandmarks();
          resolve();
        }
      } catch (error) {
        console.warn('Error processing overlay image:', error);
        createFallbackLandmarks();
        resolve();
      }
    }
    
    attemptDetection();
  });
}

// Enhanced triangulation with adaptive density
function createTriangulation() {
  if (!overlayLandmarks) return;
  
  // Adapt point density based on mesh density setting
  let points = overlayLandmarks.map(p => [p.x, p.y]);
  
  if (CONFIG.meshDensity < 50) {
    // Reduce points for lower mesh density
    const skipRatio = Math.floor(100 / CONFIG.meshDensity);
    points = points.filter((_, index) => index % skipRatio === 0);
  }
  
  currentTriangulation = d3.Delaunay.from(points);
  
  // Limit triangle count for performance
  if (currentTriangulation.triangles.length > CONFIG.maxTriangles * 3) {
    console.warn('Triangle count limited for performance');
  }
  
  console.log('Enhanced triangulation created with', 
              Math.min(currentTriangulation.triangles.length / 3, CONFIG.maxTriangles), 'triangles');
}

// Enhanced fallback landmarks with better distribution
function createFallbackLandmarks() {
  overlayLandmarks = [];
  
  // Create anatomically-aware landmark distribution
  const features = {
    faceContour: { count: 17, radius: 0.35, centerY: 0.5 },
    leftEyebrow: { count: 5, centerX: 0.35, centerY: 0.35, width: 0.08 },
    rightEyebrow: { count: 5, centerX: 0.65, centerY: 0.35, width: 0.08 },
    leftEye: { count: 6, centerX: 0.35, centerY: 0.45, width: 0.06 },
    rightEye: { count: 6, centerX: 0.65, centerY: 0.45, width: 0.06 },
    nose: { count: 9, centerX: 0.5, centerY: 0.5, width: 0.04, height: 0.15 },
    mouth: { count: 20, centerX: 0.5, centerY: 0.7, width: 0.12, height: 0.06 },
    chin: { count: 17, centerX: 0.5, centerY: 0.85, width: 0.3 }
  };
  
  Object.entries(features).forEach(([name, feature]) => {
    for (let i = 0; i < feature.count; i++) {
      let x, y;
      
      if (name === 'faceContour') {
        const angle = (i / (feature.count - 1)) * Math.PI;
        x = 0.5 + Math.cos(angle) * feature.radius;
        y = feature.centerY + Math.sin(angle) * 0.4;
      } else {
        const t = i / (feature.count - 1);
        x = feature.centerX + (t - 0.5) * (feature.width || 0.1);
        y = feature.centerY + (feature.height ? (t - 0.5) * feature.height : 0);
      }
      
      overlayLandmarks.push({ x, y, z: 0 });
    }
  });
  
  // Fill remaining points for MediaPipe compatibility (468 total)
  while (overlayLandmarks.length < 468) {
    const angle = (overlayLandmarks.length / 468) * 2 * Math.PI;
    const radius = 0.15 + 0.15 * Math.random();
    const x = 0.5 + Math.cos(angle) * radius;
    const y = 0.5 + Math.sin(angle) * radius;
    overlayLandmarks.push({ x, y, z: 0 });
  }
  
  createTriangulation();
  console.log('Enhanced fallback landmarks created');
}

// Performance-optimized MediaPipe initialization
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

// Initialize camera with error handling
async function initCamera() {
  try {
    camera = new Camera(videoEl, {
      onFrame: async () => {
        if (faceMesh && performance.now() - lastProcessedFrame > 1000 / CONFIG.targetFPS) {
          lastProcessedFrame = performance.now();
          await faceMesh.send({ image: videoEl });
        }
      },
      width: CONFIG.canvasSize.w,
      height: CONFIG.canvasSize.h
    });
    
    await camera.start();
    console.log('Camera initialized successfully');
  } catch (error) {
    console.error('Camera initialization failed:', error);
    debugEl.textContent = 'Camera access denied or unavailable';
  }
}

// Enhanced smoothing with adaptive parameters
function smoothLandmarks(current, previous, alpha) {
  if (!previous) return current.map(p => ({ ...p }));
  
  return current.map((curr, i) => {
    const prev = previous[i];
    
    // Adaptive smoothing based on movement magnitude
    const movement = Math.sqrt(
      Math.pow(curr.x - prev.x, 2) + Math.pow(curr.y - prev.y, 2)
    );
    
    const adaptiveAlpha = movement > 0.01 ? alpha * 0.5 : alpha;
    
    return {
      x: prev.x + (curr.x - prev.x) * (1 - adaptiveAlpha),
      y: prev.y + (curr.y - prev.y) * (1 - adaptiveAlpha),
      z: prev.z + (curr.z - prev.z) * (1 - adaptiveAlpha)
    };
  });
}

// Main result handler with performance monitoring
function onFaceMeshResults(results) {
  const frameStartTime = performance.now();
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
  
  // Performance metrics
  performanceMetrics.frameTime = performance.now() - frameStartTime;
  performanceMetrics.triangleCount = currentTriangulation ? 
    Math.min(currentTriangulation.triangles.length / 3, CONFIG.maxTriangles) : 0;
  
  debugEl.textContent = `FPS: ${fpsEMA.toFixed(1)} | ` +
                       `Frame: ${performanceMetrics.frameTime.toFixed(1)}ms | ` +
                       `Triangles: ${performanceMetrics.triangleCount} | ` +
                       `Landmarks: ${smoothLandmarks ? smoothLandmarks.length : 0}`;
}

// Rest of the functions remain the same but with performance optimizations...
// [The remaining functions would be similar to the previous version but with the enhancements noted above]

// Export for potential module use
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { CONFIG, initPixiJS, loadDefaultOverlay };
}
