// Complete MediaPipe + PixiJS Face Morphing Implementation
// This file contains the full implementation for reference

class FaceMorphingEngine {
  constructor(config = {}) {
    this.config = {
      canvasSize: { w: 640, h: 480 },
      smoothing: 0.65,
      morphStrength: 0.8,
      meshDensity: 50,
      faceMaskOnly: true,
      showWireframe: false,
      showLandmarks: true,
      defaultOverlayImage: 'face.jpg',
      performanceMode: true,
      eyeballHoleSize: 12,
      lipHoleScale: 0.7,
      ...config
    };
    
    this.initialized = false;
    this.app = null;
    this.faceMesh = null;
    this.camera = null;
    this.overlayTexture = null;
    this.videoTexture = null;
    this.smoothLandmarks = null;
    this.overlayLandmarks = null;
    this.currentTriangulation = null;
    this.morphContainer = null;
    this.meshGraphics = null;
    this.landmarkGraphics = null;
    
    // Performance tracking
    this.lastFrameTime = performance.now();
    this.fpsEMA = 0;
    this.frameCount = 0;
  }
  
  async initialize(pixiContainer, videoElement, trackingCanvas) {
    try {
      this.pixiContainer = pixiContainer;
      this.videoElement = videoElement;
      this.trackingCanvas = trackingCanvas;
      this.trackingCtx = trackingCanvas.getContext('2d');
      
      await this.initializePixiJS();
      await this.initializeMediaPipe();
      await this.loadDefaultOverlay();
      await this.initializeCamera();
      
      this.initialized = true;
      console.log('Face Morphing Engine initialized successfully');
      
      return true;
    } catch (error) {
      console.error('Initialization failed:', error);
      throw error;
    }
  }
  
  async initializePixiJS() {
    this.app = new PIXI.Application({
      width: this.config.canvasSize.w,
      height: this.config.canvasSize.h,
      backgroundColor: 0x000000,
      antialias: !this.config.performanceMode,
      resolution: window.devicePixelRatio || 1,
      autoDensity: true,
      powerPreference: 'high-performance'
    });
    
    this.pixiContainer.appendChild(this.app.view);
    
    // Create containers
    this.morphContainer = new PIXI.Container();
    this.meshGraphics = new PIXI.Graphics();
    this.landmarkGraphics = new PIXI.Graphics();
    
    this.app.stage.addChild(this.morphContainer);
    this.app.stage.addChild(this.meshGraphics);
    this.app.stage.addChild(this.landmarkGraphics);
    
    // Performance optimizations
    if (this.config.performanceMode) {
      this.app.ticker.maxFPS = 30;
      PIXI.settings.PRECISION_FRAGMENT = PIXI.PRECISION.MEDIUM;
    }
  }
  
  async initializeMediaPipe() {
    this.faceMesh = new FaceMesh({
      locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/face_mesh/${file}`
    });
    
    this.faceMesh.setOptions({
      maxNumFaces: 1,
      refineLandmarks: true,
      minDetectionConfidence: 0.5,
      minTrackingConfidence: 0.5
    });
    
    this.faceMesh.onResults(this.onFaceMeshResults.bind(this));
  }
  
  async loadDefaultOverlay() {
    try {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      
      await new Promise((resolve, reject) => {
        img.onload = resolve;
        img.onerror = () => {
          this.createFallbackOverlay();
          resolve();
        };
        img.src = this.config.defaultOverlayImage;
      });
      
      if (img.complete && img.naturalWidth > 0) {
        this.overlayTexture = PIXI.Texture.from(img);
        await this.detectOverlayLandmarks();
      }
    } catch (error) {
      this.createFallbackOverlay();
    }
  }
  
  createFallbackOverlay() {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 512;
    const ctx = canvas.getContext('2d');
    
    // Create gradient face
    const gradient = ctx.createRadialGradient(256, 256, 0, 256, 256, 256);
    gradient.addColorStop(0, '#ffdbac');
    gradient.addColorStop(0.7, '#d4a574');
    gradient.addColorStop(1, '#b8956a');
    
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.ellipse(256, 256, 180, 220, 0, 0, Math.PI * 2);
    ctx.fill();
    
    // Add facial features
    this.addFacialFeatures(ctx, 256, 256);
    
    this.overlayTexture = PIXI.Texture.from(canvas);
    this.createFallbackLandmarks();
  }
  
  addFacialFeatures(ctx, centerX, centerY) {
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
  }
  
  async detectOverlayLandmarks() {
    return new Promise((resolve) => {
      const mesh = new FaceMesh({
        locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/face_mesh/${file}`
      });
      
      mesh.setOptions({
        maxNumFaces: 1,
        refineLandmarks: true,
        minDetectionConfidence: 0.3,
        minTrackingConfidence: 0.3
      });
      
      mesh.onResults((results) => {
        if (results.multiFaceLandmarks && results.multiFaceLandmarks.length > 0) {
          this.overlayLandmarks = results.multiFaceLandmarks[0];
          this.createTriangulation();
        } else {
          this.createFallbackLandmarks();
        }
        mesh.close();
        resolve();
      });
      
      // Process overlay image
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');
      canvas.width = this.overlayTexture.baseTexture.width || 512;
      canvas.height = this.overlayTexture.baseTexture.height || 512;
      
      const source = this.overlayTexture.baseTexture.resource?.source;
      if (source) {
        ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
        mesh.send({ image: canvas });
      } else {
        this.createFallbackLandmarks();
        resolve();
      }
    });
  }
  
  createFallbackLandmarks() {
    this.overlayLandmarks = [];
    
    // Create anatomically-correct landmark distribution
    const faceCenter = { x: 0.5, y: 0.5 };
    const faceRadius = 0.35;
    
    // Face contour (17 points)
    for (let i = 0; i < 17; i++) {
      const angle = (i / 16) * Math.PI;
      this.overlayLandmarks.push({
        x: faceCenter.x + Math.cos(angle) * faceRadius,
        y: faceCenter.y + Math.sin(angle) * faceRadius * 1.2,
        z: 0
      });
    }
    
    // Fill remaining points with distributed pattern
    while (this.overlayLandmarks.length < 468) {
      const angle = (this.overlayLandmarks.length / 468) * 2 * Math.PI;
      const radius = 0.1 + 0.25 * Math.random();
      this.overlayLandmarks.push({
        x: faceCenter.x + Math.cos(angle) * radius,
        y: faceCenter.y + Math.sin(angle) * radius,
        z: 0
      });
    }
    
    this.createTriangulation();
  }
  
  createTriangulation() {
    if (!this.overlayLandmarks) return;
    
    let points = this.overlayLandmarks.map(p => [p.x, p.y]);
    
    // Optimize point density based on performance settings
    if (this.config.performanceMode && this.config.meshDensity < 50) {
      const skipRatio = Math.floor(100 / this.config.meshDensity);
      points = points.filter((_, index) => index % skipRatio === 0);
    }
    
    this.currentTriangulation = d3.Delaunay.from(points);
  }
  
  async initializeCamera() {
    this.camera = new Camera(this.videoElement, {
      onFrame: async () => {
        if (this.faceMesh) {
          await this.faceMesh.send({ image: this.videoElement });
        }
      },
      width: this.config.canvasSize.w,
      height: this.config.canvasSize.h
    });
    
    await this.camera.start();
  }
  
  onFaceMeshResults(results) {
    this.updateFPS();
    
    // Draw video feed on tracking canvas
    this.trackingCtx.clearRect(0, 0, this.trackingCanvas.width, this.trackingCanvas.height);
    this.trackingCtx.drawImage(results.image, 0, 0, this.trackingCanvas.width, this.trackingCanvas.height);
    
    if (results.multiFaceLandmarks && results.multiFaceLandmarks.length > 0) {
      const landmarks = results.multiFaceLandmarks[0];
      this.smoothLandmarks = this.applySmoothingToLandmarks(landmarks);
      
      if (this.config.showLandmarks) {
        this.drawLandmarksOnCanvas(this.smoothLandmarks);
      }
      
      this.updatePixiMorph(this.smoothLandmarks, results.image);
    }
    
    this.frameCount++;
  }
  
  applySmoothingToLandmarks(landmarks) {
    if (!this.smoothLandmarks) {
      return landmarks.map(p => ({ ...p }));
    }
    
    return landmarks.map((curr, i) => {
      const prev = this.smoothLandmarks[i];
      const alpha = this.config.smoothing;
      
      return {
        x: prev.x + (curr.x - prev.x) * (1 - alpha),
        y: prev.y + (curr.y - prev.y) * (1 - alpha),
        z: prev.z + (curr.z - prev.z) * (1 - alpha)
      };
    });
  }
  
  drawLandmarksOnCanvas(landmarks) {
    this.trackingCtx.save();
    this.trackingCtx.fillStyle = '#00ff88';
    
    landmarks.forEach(point => {
      const x = point.x * this.trackingCanvas.width;
      const y = point.y * this.trackingCanvas.height;
      this.trackingCtx.beginPath();
      this.trackingCtx.arc(x, y, 2, 0, Math.PI * 2);
      this.trackingCtx.fill();
    });
    
    this.trackingCtx.restore();
  }
  
  updatePixiMorph(landmarks, videoFrame) {
    if (!this.overlayTexture || !this.overlayLandmarks || !this.currentTriangulation) {
      return;
    }
    
    // Clear previous graphics
    this.meshGraphics.clear();
    this.landmarkGraphics.clear();
    this.morphContainer.removeChildren();
    
    // Update video texture
    this.updateVideoTexture(videoFrame);
    
    // Create background video sprite
    const videoSprite = new PIXI.Sprite(this.videoTexture);
    this.morphContainer.addChild(videoSprite);
    
    // Perform morphing
    this.performTriangularMorph(landmarks);
    
    // Draw debug information
    if (this.config.showWireframe) {
      this.drawWireframe(landmarks);
    }
    
    if (this.config.showLandmarks) {
      this.drawLandmarksPixi(landmarks);
    }
  }
  
  updateVideoTexture(videoFrame) {
    if (!this.videoTexture) {
      const canvas = document.createElement('canvas');
      canvas.width = this.config.canvasSize.w;
      canvas.height = this.config.canvasSize.h;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(videoFrame, 0, 0, canvas.width, canvas.height);
      this.videoTexture = PIXI.Texture.from(canvas);
    } else {
      const canvas = document.createElement('canvas');
      canvas.width = this.config.canvasSize.w;
      canvas.height = this.config.canvasSize.h;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(videoFrame, 0, 0, canvas.width, canvas.height);
      this.videoTexture.baseTexture.resource.source = canvas;
      this.videoTexture.baseTexture.update();
    }
  }
  
  performTriangularMorph(landmarks) {
    const triangles = this.currentTriangulation.triangles;
    const sourcePoints = this.overlayLandmarks;
    const targetPoints = landmarks;
    
    // Create face hull for masking if enabled
    let faceHull = null;
    if (this.config.faceMaskOnly) {
      faceHull = this.computeFaceHull(landmarks);
    }
    
    // Define face regions to exclude (eyes, mouth, nostrils)
    const excludedRegions = this.getExcludedFaceRegions(landmarks);
    
    const maxTriangles = this.config.performanceMode ? 500 : 1000;
    const triangleCount = Math.min(triangles.length / 3, maxTriangles);
    
    for (let i = 0; i < triangleCount * 3; i += 3) {
      const i0 = triangles[i];
      const i1 = triangles[i + 1];
      const i2 = triangles[i + 2];
      
      if (i0 >= sourcePoints.length || i1 >= sourcePoints.length || i2 >= sourcePoints.length) continue;
      if (i0 >= targetPoints.length || i1 >= targetPoints.length || i2 >= targetPoints.length) continue;
      
      const src = [sourcePoints[i0], sourcePoints[i1], sourcePoints[i2]];
      const tgt = [targetPoints[i0], targetPoints[i1], targetPoints[i2]];
      
      // Check if triangle is within face boundary
      if (faceHull && !this.isTriangleInHull(tgt, faceHull)) {
        continue;
      }
      
      // Skip triangles that are in excluded regions (eyes, mouth)
      if (this.isTriangleInExcludedRegion(tgt, excludedRegions)) {
        continue;
      }
      
      this.createMorphedTriangle(src, tgt);
    }
  }
  
  createMorphedTriangle(sourceTriangle, targetTriangle) {
    // Calculate target positions in screen space
    const targets = targetTriangle.map(p => ({
      x: p.x * this.config.canvasSize.w,
      y: p.y * this.config.canvasSize.h
    }));
    
    // Check for degenerate triangle
    const area = Math.abs(
      (targets[1].x - targets[0].x) * (targets[2].y - targets[0].y) - 
      (targets[2].x - targets[0].x) * (targets[1].y - targets[0].y)
    );
    
    if (area < 1) return;
    
    // Create geometry
    const vertices = new Float32Array([
      targets[0].x, targets[0].y,
      targets[1].x, targets[1].y,
      targets[2].x, targets[2].y
    ]);
    
    const uvs = new Float32Array([
      sourceTriangle[0].x, sourceTriangle[0].y,
      sourceTriangle[1].x, sourceTriangle[1].y,
      sourceTriangle[2].x, sourceTriangle[2].y
    ]);
    
    const indices = new Uint16Array([0, 1, 2]);
    
    const geometry = new PIXI.Geometry()
      .addAttribute('aVertexPosition', vertices, 2)
      .addAttribute('aTextureCoord', uvs, 2)
      .addIndex(indices);
    
    const material = new PIXI.MeshMaterial(this.overlayTexture);
    material.alpha = this.config.morphStrength;
    
    const mesh = new PIXI.Mesh(geometry, material);
    mesh.blendMode = PIXI.BLEND_MODES.NORMAL;
    
    this.morphContainer.addChild(mesh);
  }
  
  computeFaceHull(landmarks) {
    const points = landmarks.map(p => ({
      x: p.x * this.config.canvasSize.w,
      y: p.y * this.config.canvasSize.h
    }));
    
    // Gift wrapping algorithm for convex hull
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
  
  isTriangleInHull(triangle, hull) {
    const centroid = {
      x: (triangle[0].x + triangle[1].x + triangle[2].x) / 3 * this.config.canvasSize.w,
      y: (triangle[0].y + triangle[1].y + triangle[2].y) / 3 * this.config.canvasSize.h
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
  
  getExcludedFaceRegions(landmarks) {
    const regions = [];
    
    // Left eyeball (pupil area - using eye center landmarks)
    // MediaPipe landmarks: 468-472 are iris landmarks, but may not always be available
    // Fallback to calculating center of eye using corner landmarks
    const leftEyeCornerIndices = [33, 133]; // Left and right corners of left eye
    const leftEyeTopBottomIndices = [159, 145]; // Top and bottom of left eye for more precise center
    
    if (leftEyeCornerIndices.every(i => i < landmarks.length) && leftEyeTopBottomIndices.every(i => i < landmarks.length)) {
      const allLeftEyeIndices = [...leftEyeCornerIndices, ...leftEyeTopBottomIndices];
      regions.push({
        type: 'leftEyeball',
        center: this.getRegionCenter(landmarks, allLeftEyeIndices),
        radius: this.config.eyeballHoleSize // Configurable radius for eyeball
      });
    }
    
    // Right eyeball (pupil area)
    const rightEyeCornerIndices = [362, 263]; // Left and right corners of right eye
    const rightEyeTopBottomIndices = [386, 374]; // Top and bottom of right eye
    
    if (rightEyeCornerIndices.every(i => i < landmarks.length) && rightEyeTopBottomIndices.every(i => i < landmarks.length)) {
      const allRightEyeIndices = [...rightEyeCornerIndices, ...rightEyeTopBottomIndices];
      regions.push({
        type: 'rightEyeball',
        center: this.getRegionCenter(landmarks, allRightEyeIndices),
        radius: this.config.eyeballHoleSize // Configurable radius for eyeball
      });
    }
    
    // Lips only (inner and outer lip boundaries)
    const upperLipIndices = [12, 15, 16, 17, 18]; // Upper lip center and sides
    const lowerLipIndices = [175, 0, 11, 269, 270, 267]; // Lower lip center and sides
    const lipIndices = [...upperLipIndices, ...lowerLipIndices];
    
    if (lipIndices.every(i => i < landmarks.length)) {
      regions.push({
        type: 'lips',
        center: this.getRegionCenter(landmarks, lipIndices),
        radius: this.getRegionRadius(landmarks, lipIndices) * this.config.lipHoleScale // Configurable scale for lip area
      });
    }
    
    // Keep nostril regions as they were (these are already appropriately sized)
    const leftNostrilIndices = [219, 220, 305, 290];
    const rightNostrilIndices = [94, 2, 97, 98];
    
    if (leftNostrilIndices.every(i => i < landmarks.length)) {
      regions.push({
        type: 'leftNostril',
        center: this.getRegionCenter(landmarks, leftNostrilIndices),
        radius: this.getRegionRadius(landmarks, leftNostrilIndices) * 1.2
      });
    }
    
    if (rightNostrilIndices.every(i => i < landmarks.length)) {
      regions.push({
        type: 'rightNostril',
        center: this.getRegionCenter(landmarks, rightNostrilIndices),
        radius: this.getRegionRadius(landmarks, rightNostrilIndices) * 1.2
      });
    }
    
    return regions;
  }
  
  getRegionCenter(landmarks, indices) {
    let sumX = 0, sumY = 0;
    for (const idx of indices) {
      if (idx < landmarks.length) {
        sumX += landmarks[idx].x;
        sumY += landmarks[idx].y;
      }
    }
    return {
      x: (sumX / indices.length) * this.config.canvasSize.w,
      y: (sumY / indices.length) * this.config.canvasSize.h
    };
  }
  
  getRegionRadius(landmarks, indices) {
    const center = this.getRegionCenter(landmarks, indices);
    let maxDistance = 0;
    
    for (const idx of indices) {
      if (idx < landmarks.length) {
        const x = landmarks[idx].x * this.config.canvasSize.w;
        const y = landmarks[idx].y * this.config.canvasSize.h;
        const distance = Math.sqrt((x - center.x) ** 2 + (y - center.y) ** 2);
        maxDistance = Math.max(maxDistance, distance);
      }
    }
    
    return maxDistance;
  }
  
  isTriangleInExcludedRegion(triangle, excludedRegions) {
    // Calculate triangle centroid
    const centroid = {
      x: (triangle[0].x + triangle[1].x + triangle[2].x) / 3 * this.config.canvasSize.w,
      y: (triangle[0].y + triangle[1].y + triangle[2].y) / 3 * this.config.canvasSize.h
    };
    
    // Check if centroid is within any excluded region
    for (const region of excludedRegions) {
      const distance = Math.sqrt(
        (centroid.x - region.center.x) ** 2 + 
        (centroid.y - region.center.y) ** 2
      );
      
      if (distance < region.radius) {
        return true;
      }
    }
    
    return false;
  }
  
  drawWireframe(landmarks) {
    if (!this.currentTriangulation) return;
    
    this.meshGraphics.lineStyle(1, 0x00ff88, 0.3);
    
    const triangles = this.currentTriangulation.triangles;
    const maxTriangles = this.config.performanceMode ? 200 : 500;
    
    for (let i = 0; i < Math.min(triangles.length, maxTriangles * 3); i += 3) {
      const i0 = triangles[i];
      const i1 = triangles[i + 1];
      const i2 = triangles[i + 2];
      
      if (i0 >= landmarks.length || i1 >= landmarks.length || i2 >= landmarks.length) continue;
      
      const p0 = landmarks[i0];
      const p1 = landmarks[i1];
      const p2 = landmarks[i2];
      
      const x0 = p0.x * this.config.canvasSize.w;
      const y0 = p0.y * this.config.canvasSize.h;
      const x1 = p1.x * this.config.canvasSize.w;
      const y1 = p1.y * this.config.canvasSize.h;
      const x2 = p2.x * this.config.canvasSize.w;
      const y2 = p2.y * this.config.canvasSize.h;
      
      this.meshGraphics.moveTo(x0, y0);
      this.meshGraphics.lineTo(x1, y1);
      this.meshGraphics.lineTo(x2, y2);
      this.meshGraphics.lineTo(x0, y0);
    }
  }
  
  drawLandmarksPixi(landmarks) {
    this.landmarkGraphics.beginFill(0xff0088, 0.8);
    
    landmarks.forEach(point => {
      const x = point.x * this.config.canvasSize.w;
      const y = point.y * this.config.canvasSize.h;
      this.landmarkGraphics.drawCircle(x, y, 2);
    });
    
    this.landmarkGraphics.endFill();
  }
  
  updateFPS() {
    const now = performance.now();
    const dt = now - this.lastFrameTime;
    this.lastFrameTime = now;
    const instFPS = 1000 / dt;
    this.fpsEMA = this.fpsEMA ? this.fpsEMA * 0.9 + instFPS * 0.1 : instFPS;
  }
  
  // Public API methods
  setMorphStrength(value) {
    this.config.morphStrength = Math.max(0, Math.min(1, value));
  }
  
  setMeshDensity(value) {
    this.config.meshDensity = Math.max(10, Math.min(100, value));
    if (this.overlayLandmarks) {
      this.createTriangulation();
    }
  }
  
  setSmoothing(value) {
    this.config.smoothing = Math.max(0, Math.min(0.95, value));
  }
  
  toggleFaceMask(enabled) {
    this.config.faceMaskOnly = enabled;
  }
  
  toggleWireframe(enabled) {
    this.config.showWireframe = enabled;
  }
  
  toggleLandmarks(enabled) {
    this.config.showLandmarks = enabled;
  }
  
  setEyeballHoleSize(size) {
    this.config.eyeballHoleSize = Math.max(5, Math.min(25, size));
  }
  
  setLipHoleScale(scale) {
    this.config.lipHoleScale = Math.max(0.3, Math.min(1.2, scale));
  }
  
  async loadCustomOverlay(imageSource) {
    try {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      
      await new Promise((resolve, reject) => {
        img.onload = resolve;
        img.onerror = reject;
        img.src = imageSource;
      });
      
      this.overlayTexture = PIXI.Texture.from(img);
      await this.detectOverlayLandmarks();
      
      return true;
    } catch (error) {
      console.error('Failed to load custom overlay:', error);
      return false;
    }
  }
  
  getPerformanceMetrics() {
    return {
      fps: this.fpsEMA,
      frameCount: this.frameCount,
      triangleCount: this.currentTriangulation ? this.currentTriangulation.triangles.length / 3 : 0,
      landmarkCount: this.smoothLandmarks ? this.smoothLandmarks.length : 0,
      initialized: this.initialized
    };
  }
  
  destroy() {
    if (this.app) {
      this.app.destroy(true);
    }
    
    if (this.camera) {
      this.camera.stop();
    }
    
    if (this.faceMesh) {
      this.faceMesh.close();
    }
    
    this.initialized = false;
  }
}

// Export for use
if (typeof module !== 'undefined' && module.exports) {
  module.exports = FaceMorphingEngine;
} else if (typeof window !== 'undefined') {
  window.FaceMorphingEngine = FaceMorphingEngine;
}
