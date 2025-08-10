// main.js
// Real-time face mesh overlay with smoothing + perspective warp using raw Web APIs + MediaPipe only.

// CONFIG
const CONFIG = {
  canvasSize: { w: 640, h: 480 },
  smoothing: 0.65,
  targetFPS: 30,
  overlayImage: 'download1.png',
  overlayAlpha: 0.85,
  drawLandmarks: true,
  landmarkColor: '#00ff88',
  landmarkSize: 2.2,
  // Fallback manual coordinates (only used if automatic landmark detection on download1.png fails)
  fallbackSourcePoints: {
    leftTemple: { x: 140, y: 190 },
    rightTemple:{ x: 372, y: 188 },
    chin:       { x: 256, y: 420 },
    noseBridge: { x: 256, y: 150 }
  },
  lm: { leftTemple: 127, rightTemple: 356, chin: 152, noseBridge: 6 },
  drawOverlayMarkers: false,
  overlayMarkerColor: '#ff2d55',
  overlayMarkerSize: 4,
  useMeshDeform: false,   // enable expression-following warp
  useDelaunayMesh: false, // NEW: enable full triangulation warp
  gridCols: 28,
  gridRows: 28,
  rbfSubset: [ // expressive & structural landmarks
    61,146,91,181,84,17,314,405,321,375,291,308, // outer mouth
    78,95,88,178,87,14,317,402,318,324,308,191,  // inner mouth
    33,133,362,263,                               // eye corners
    159,145,386,374,                              // upper/lower eyelids
    46,53,52,65,55,285,295,282,295,                 // cheeks / mid
    6,197,195,5,4,1,10,152,                       // center / chin
    127,234,93,132, 356,454,323,361               // temples / brows
  ],
  autoFullSubset: true,   // NEW: replace rbfSubset with all landmarks once overlay landmarks detected
  faceMaskOnly: true,      // crop overlay to convex hull of live landmarks
  wireframeColor: 'rgba(0,255,136,0.3)',
  drawWireframe: false,
  edgeBlendRadius: 15      // pixels to blend at edges for smooth transition
};

const videoEl = document.getElementById('video');
const canvas = document.getElementById('output');
const ctx = canvas.getContext('2d');
const debugEl = document.getElementById('debug');
const trackCanvas = document.getElementById('track');
const tctx = trackCanvas.getContext('2d');

canvas.width = CONFIG.canvasSize.w;
canvas.height = CONFIG.canvasSize.h;
trackCanvas.width = CONFIG.canvasSize.w;
trackCanvas.height = CONFIG.canvasSize.h;

// Load overlay image
const overlayImg = new Image();
overlayImg.src = CONFIG.overlayImage;
let overlayReady = false;
overlayImg.onload = () => { overlayReady = true; detectOverlayLandmarks(); };

// Smoothing store
let smoothLandmarks = null; // array of {x,y,z}
let overlayLandmarks = null; // detected landmarks on overlay image

// Delaunay triangulation
let delaunay = null;
let triangles = null;

// Utility: Exponential moving average smoothing
function smooth(current, previous, alpha) {
  if (!previous) return current.map(p => ({...p}));
  const out = [];
  for (let i = 0; i < current.length; i++) {
    const c = current[i];
    const p = previous[i];
    out.push({
      x: p.x + (c.x - p.x) * (1 - alpha),
      y: p.y + (c.y - p.y) * (1 - alpha),
      z: p.z + (c.z - p.z) * (1 - alpha)
    });
  }
  return out;
}

// Perspective transform helper using canvas setTransform per triangle warp.
// We approximate a quad warp by splitting into two triangles.
function drawWarpedQuad(image, quad, destCtx, alpha=1.0) {
  // quad: [{x,y},...] length 4 ordered TL, TR, BR, BL (clockwise)
  // We'll map the full image to this quad.
  // Split into two triangles: TL, TR, BR and TL, BR, BL
  const w = image.width; const h = image.height;
  const src = [
    {x:0,y:0}, {x:w,y:0}, {x:w,y:h}, {x:0,y:h}
  ];
  destCtx.save();
  destCtx.globalAlpha = alpha;
  drawTexturedTriangle(destCtx, image, [src[0],src[1],src[2]], [quad[0],quad[1],quad[2]]);
  drawTexturedTriangle(destCtx, image, [src[0],src[2],src[3]], [quad[0],quad[2],quad[3]]);
  destCtx.restore();
}

function drawTexturedTriangle(ctx, img, srcTri, dstTri) {
  // Using algorithm adapted from: general affine mapping for triangles.
  ctx.save();

  // Compute transform matrix from src to dst
  const [s0,s1,s2] = srcTri;
  const [d0,d1,d2] = dstTri;

  const denom = (s0.x*(s1.y - s2.y) + s1.x*(s2.y - s0.y) + s2.x*(s0.y - s1.y));
  if (Math.abs(denom) < 1e-5) { ctx.restore(); return; }

  // Solve affine transform components
  const a11 = (d0.x*(s1.y - s2.y) + d1.x*(s2.y - s0.y) + d2.x*(s0.y - s1.y)) / denom;
  const a12 = (d0.y*(s1.y - s2.y) + d1.y*(s2.y - s0.y) + d2.y*(s0.y - s1.y)) / denom;
  const a21 = (d0.x*(s2.x - s1.x) + d1.x*(s0.x - s2.x) + d2.x*(s1.x - s0.x)) / denom;
  const a22 = (d0.y*(s2.x - s1.x) + d1.y*(s0.x - s2.x) + d2.y*(s1.x - s0.x)) / denom;
  const b1  = (d0.x*(s1.x*s2.y - s2.x*s1.y) + d1.x*(s2.x*s0.y - s0.x*s2.y) + d2.x*(s0.x*s1.y - s1.x*s0.y)) / denom;
  const b2  = (d0.y*(s1.x*s2.y - s2.x*s1.y) + d1.y*(s2.x*s0.y - s0.x*s2.y) + d2.y*(s0.x*s1.y - s1.x*s0.y)) / denom;

  ctx.beginPath();
  ctx.moveTo(d0.x, d0.y);
  ctx.lineTo(d1.x, d1.y);
  ctx.lineTo(d2.x, d2.y);
  ctx.closePath();
  ctx.clip();

  ctx.transform(a11, a12, a21, a22, b1, b2);
  ctx.drawImage(img, s0.x, s0.y, img.width, img.height);
  ctx.restore();
}

function landmarksToQuad(lm) {
  // Determine orientation & scale from chosen landmarks.
  const L = lm[CONFIG.lm.leftTemple];
  const R = lm[CONFIG.lm.rightTemple];
  const C = lm[CONFIG.lm.chin];
  const N = lm[CONFIG.lm.noseBridge];
  // Convert normalized to pixel
  function px(p) {
    return { x: p.x * canvas.width, y: p.y * canvas.height };
  }
  const pL = px(L), pR = px(R), pC = px(C), pN = px(N);

  // Face width & height approximation
  const width = Math.hypot(pR.x - pL.x, pR.y - pL.y);
  const height = Math.hypot(pC.x - pN.x, pC.y - pN.y) * 2.0; // extend a bit

  // Center point mid between noseBridge & chin (weighted)
  const center = { x: (pN.x*0.4 + pC.x*0.6), y: (pN.y*0.4 + pC.y*0.6) };

  // Face angle
  const angle = Math.atan2(pR.y - pL.y, pR.x - pL.x);

  // Build quad around center rotated by angle
  const hw = width * 0.6;  // scale factor adjust image covering
  const hh = height * 0.65;

  function rot(dx, dy) {
    return {
      x: center.x + dx * Math.cos(angle) - dy * Math.sin(angle),
      y: center.y + dx * Math.sin(angle) + dy * Math.cos(angle)
    };
  }
  const tl = rot(-hw, -hh);
  const tr = rot(hw, -hh);
  const br = rot(hw, hh);
  const bl = rot(-hw, hh);
  return [tl,tr,br,bl];
}

let lastFrameTime = performance.now();
let fpsEMA = 0;

function similarityTransform(srcPairs, dstPairs) {
  // srcPairs, dstPairs: arrays of points (>=2) with {x,y}
  const n = srcPairs.length;
  let csx=0,csy=0,cdx=0,cdy=0;
  for (let i=0;i<n;i++){ csx+=srcPairs[i].x; csy+=srcPairs[i].y; cdx+=dstPairs[i].x; cdy+=dstPairs[i].y; }
  csx/=n; csy/=n; cdx/=n; cdy/=n;
  let numA=0,numB=0,den=0;
  for (let i=0;i<n;i++){
    const sx = srcPairs[i].x - csx;
    const sy = srcPairs[i].y - csy;
    const dx = dstPairs[i].x - cdx;
    const dy = dstPairs[i].y - cdy;
    numA += sx*dx + sy*dy;      // scale*cosθ * denom part
    numB += sx*dy - sy*dx;      // scale*sinθ * denom part
    den  += sx*sx + sy*sy;
  }
  if (den < 1e-6) return null;
  const a = numA/den; // scale*cosθ
  const b = numB/den; // scale*sinθ
  function transform(p){
    const x = p.x - csx;
    const y = p.y - csy;
    return { x: a*x - b*y + cdx, y: b*x + a*y + cdy };
  }
  return { a, b, csx, csy, cdx, cdy, transform };
}

function buildQuadFromSimilarity(img, tf){
  const W = img.width, H = img.height;
  const tl = tf.transform({x:0,y:0});
  const tr = tf.transform({x:W,y:0});
  const br = tf.transform({x:W,y:H});
  const bl = tf.transform({x:0,y:H});
  return [tl,tr,br,bl];
}

function drawOverlay(sLm){
  if (!overlayReady) return;
  const d = CONFIG.lm;
  // Destination (live) points in pixels
  const dest = [sLm[d.leftTemple], sLm[d.rightTemple], sLm[d.chin], sLm[d.noseBridge]]
    .map(p=>({x:p.x*canvas.width,y:p.y*canvas.height}));
  // Source points: automatic if overlayLandmarks available, else fallback manual
  let srcPts;
  if (overlayLandmarks){
    const o = overlayLandmarks;
    srcPts = [o[d.leftTemple], o[d.rightTemple], o[d.chin], o[d.noseBridge]]
      .map(p=>({x:p.x*overlayImg.width, y:p.y*overlayImg.height}));
  } else {
    const f = CONFIG.fallbackSourcePoints;
    srcPts = [f.leftTemple, f.rightTemple, f.chin, f.noseBridge];
  }
  const tf = similarityTransform(srcPts, dest);
  if(!tf) return;
  
  const quad = buildQuadFromSimilarity(overlayImg, tf);
  
  // Apply face masking if enabled
  let hull=null; 
  if (CONFIG.faceMaskOnly) hull = computeFaceHull(sLm);
  
  if (hull) { 
    // Create temporary canvas for masked overlay
    const tempCanvas = document.createElement('canvas');
    tempCanvas.width = canvas.width;
    tempCanvas.height = canvas.height;
    const tempCtx = tempCanvas.getContext('2d');
    
    // Draw overlay on temp canvas
    drawWarpedQuad(overlayImg, quad, tempCtx, 1.0);
    
    // Create gradient mask
    const maskCanvas = document.createElement('canvas');
    maskCanvas.width = canvas.width;
    maskCanvas.height = canvas.height;
    const maskCtx = maskCanvas.getContext('2d');
    
    // Draw solid face area
    maskCtx.fillStyle = '#ffffff';
    maskCtx.beginPath();
    hull.forEach((p,i)=>{ if(i===0) maskCtx.moveTo(p.x,p.y); else maskCtx.lineTo(p.x,p.y); });
    maskCtx.closePath();
    maskCtx.fill();
    
    // Create gradient for edge blending
    maskCtx.globalCompositeOperation = 'destination-out';
    maskCtx.filter = `blur(${CONFIG.edgeBlendRadius}px)`;
    maskCtx.strokeStyle = '#ffffff';
    maskCtx.lineWidth = CONFIG.edgeBlendRadius * 2;
    maskCtx.beginPath();
    hull.forEach((p,i)=>{ if(i===0) maskCtx.moveTo(p.x,p.y); else maskCtx.lineTo(p.x,p.y); });
    maskCtx.closePath();
    maskCtx.stroke();
    
    // Apply mask to overlay
    tempCtx.globalCompositeOperation = 'destination-in';
    tempCtx.drawImage(maskCanvas, 0, 0);
    
    // Draw masked overlay onto main canvas
    ctx.save();
    ctx.globalAlpha = CONFIG.overlayAlpha;
    ctx.drawImage(tempCanvas, 0, 0);
    ctx.restore();
  } else {
    // No masking, draw directly
    drawWarpedQuad(overlayImg, quad, ctx, CONFIG.overlayAlpha);
  }
}

function detectOverlayLandmarks(){
  const mesh = new FaceMesh({locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/face_mesh/${file}`});
  mesh.setOptions({
    maxNumFaces: 1,
    refineLandmarks: true,
    minDetectionConfidence: 0.5,
    minTrackingConfidence: 0.5
  });
  mesh.onResults(r => {
    if (r.multiFaceLandmarks && r.multiFaceLandmarks.length){
      overlayLandmarks = r.multiFaceLandmarks[0];
      if (CONFIG.autoFullSubset) {
        // use every landmark index for deformation
        CONFIG.rbfSubset = [...overlayLandmarks.keys ? overlayLandmarks.keys() : Array.from({length: overlayLandmarks.length}, (_,i)=>i)];
        if (Array.isArray(CONFIG.rbfSubset) && CONFIG.rbfSubset[0] && typeof CONFIG.rbfSubset[0] !== 'number') {
          // If keys() iterator produced iterator objects, rebuild numeric array
          CONFIG.rbfSubset = Array.from({length: overlayLandmarks.length}, (_,i)=>i);
        }
      }
      // Precompute Delaunay triangulation from source landmarks
      const srcPts = overlayLandmarks.map(p=>[p.x*overlayImg.width, p.y*overlayImg.height]);
      delaunay = d3.Delaunay.from(srcPts);
      triangles = delaunay.triangles;
    }
    mesh.close();
  });
  mesh.send({image: overlayImg});
}

function computeSimilarityAndDiff(sLm){
  if (!overlayLandmarks) return null;
  const d = CONFIG.lm;
  const destAnchors = [sLm[d.leftTemple], sLm[d.rightTemple], sLm[d.chin], sLm[d.noseBridge]]
    .map(p=>({x:p.x*canvas.width,y:p.y*canvas.height}));
  const srcAnchors = [overlayLandmarks[d.leftTemple], overlayLandmarks[d.rightTemple], overlayLandmarks[d.chin], overlayLandmarks[d.noseBridge]]
    .map(p=>({x:p.x*overlayImg.width,y:p.y*overlayImg.height}));
  const tf = similarityTransform(srcAnchors, destAnchors);
  if (!tf) return null;
  // Precompute diff field for subset
  const subset = CONFIG.rbfSubset.filter(i => overlayLandmarks[i]);
  const field = [];
  for (const idx of subset){
    const s = overlayLandmarks[idx];
    const srcPt = {x:s.x*overlayImg.width, y:s.y*overlayImg.height};
    const base = tf.transform(srcPt);
    const live = sLm[idx];
    const destPt = {x:live.x*canvas.width, y:live.y*canvas.height};
    field.push({src:srcPt, base, diff:{x:destPt.x - base.x, y:destPt.y - base.y}});
  }
  return { tf, field };
}

function computeFaceHull(liveLm){
  // Simple gift-wrap hull in 2D; landmarks already smoothed
  const pts = liveLm.map(p=>({x:p.x*canvas.width,y:p.y*canvas.height}));
  // Find leftmost
  let start=0; for (let i=1;i<pts.length;i++) if (pts[i].x<pts[start].x) start=i;
  const hull=[]; let p=start, q; do {
    hull.push(pts[p]); q=(p+1)%pts.length;
    for (let r=0;r<pts.length;r++){
      const cross = (pts[q].x-pts[p].x)*(pts[r].y-pts[p].y)-(pts[q].y-pts[p].y)*(pts[r].x-pts[p].x);
      if (cross<0) q=r; // choose more counter-clockwise
    }
    p=q;
  } while(p!==start && hull.length<800);
  return hull;
}

function deformPoint(p, tfData){
  const { tf, field } = tfData;
  const base = tf.transform(p);
  let sumW=0, dx=0, dy=0;
  for (const f of field){
    const dxs = p.x - f.src.x;
    const dys = p.y - f.src.y;
    const dist2 = dxs*dxs + dys*dys + 25; // epsilon + stiffness
    const w = 1/dist2; // inverse distance weighting
    dx += f.diff.x * w;
    dy += f.diff.y * w;
    sumW += w;
  }
  if (sumW>0){ base.x += dx/sumW; base.y += dy/sumW; }
  return base;
}

function drawDeformedOverlay(sLm){
  if (!overlayReady || !overlayLandmarks) return drawOverlay(sLm);
  const tfData = computeSimilarityAndDiff(sLm);
  if (!tfData) return drawOverlay(sLm);
  const cols = CONFIG.gridCols, rows = CONFIG.gridRows;
  const cellW = overlayImg.width / cols;
  const cellH = overlayImg.height / rows;
  let hull=null; if (CONFIG.faceMaskOnly) hull = computeFaceHull(sLm);
  
  if (hull) {
    // Create temporary canvas for deformed overlay
    const tempCanvas = document.createElement('canvas');
    tempCanvas.width = canvas.width;
    tempCanvas.height = canvas.height;
    const tempCtx = tempCanvas.getContext('2d');
    
    // Draw deformed overlay on temp canvas
    tempCtx.globalAlpha = 1.0;
    for (let y=0; y<rows; y++){
      for (let x=0; x<cols; x++){
        const sx = x*cellW, sy = y*cellH;
        const p00 = {x:sx, y:sy};
        const p10 = {x:sx+cellW, y:sy};
        const p11 = {x:sx+cellW, y:sy+cellH};
        const p01 = {x:sx, y:sy+cellH};
        const d00 = deformPoint(p00, tfData);
        const d10 = deformPoint(p10, tfData);
        const d11 = deformPoint(p11, tfData);
        const d01 = deformPoint(p01, tfData);
        drawTexturedTriangle(tempCtx, overlayImg, [p00,p10,p11], [d00,d10,d11]);
        drawTexturedTriangle(tempCtx, overlayImg, [p00,p11,p01], [d00,d11,d01]);
      }
    }
    
    // Create gradient mask
    const maskCanvas = document.createElement('canvas');
    maskCanvas.width = canvas.width;
    maskCanvas.height = canvas.height;
    const maskCtx = maskCanvas.getContext('2d');
    
    // Draw solid face area
    maskCtx.fillStyle = '#ffffff';
    maskCtx.beginPath();
    hull.forEach((p,i)=>{ if(i===0) maskCtx.moveTo(p.x,p.y); else maskCtx.lineTo(p.x,p.y); });
    maskCtx.closePath();
    maskCtx.fill();
    
    // Create gradient for edge blending
    maskCtx.globalCompositeOperation = 'destination-out';
    maskCtx.filter = `blur(${CONFIG.edgeBlendRadius}px)`;
    maskCtx.strokeStyle = '#ffffff';
    maskCtx.lineWidth = CONFIG.edgeBlendRadius * 2;
    maskCtx.beginPath();
    hull.forEach((p,i)=>{ if(i===0) maskCtx.moveTo(p.x,p.y); else maskCtx.lineTo(p.x,p.y); });
    maskCtx.closePath();
    maskCtx.stroke();
    
    // Apply mask to overlay
    tempCtx.globalCompositeOperation = 'destination-in';
    tempCtx.drawImage(maskCanvas, 0, 0);
    
    // Draw masked overlay onto main canvas
    ctx.save();
    ctx.globalAlpha = CONFIG.overlayAlpha;
    ctx.drawImage(tempCanvas, 0, 0);
    ctx.restore();
  } else {
    // No masking, draw directly
    ctx.save();
    ctx.globalAlpha = CONFIG.overlayAlpha;
    for (let y=0; y<rows; y++){
      for (let x=0; x<cols; x++){
        const sx = x*cellW, sy = y*cellH;
        const p00 = {x:sx, y:sy};
        const p10 = {x:sx+cellW, y:sy};
        const p11 = {x:sx+cellW, y:sy+cellH};
        const p01 = {x:sx, y:sy+cellH};
        const d00 = deformPoint(p00, tfData);
        const d10 = deformPoint(p10, tfData);
        const d11 = deformPoint(p11, tfData);
        const d01 = deformPoint(p01, tfData);
        drawTexturedTriangle(ctx, overlayImg, [p00,p10,p11], [d00,d10,d11]);
        drawTexturedTriangle(ctx, overlayImg, [p00,p11,p01], [d00,d11,d01]);
      }
    }
    ctx.restore();
  }
  
  if (CONFIG.drawOverlayMarkers){
    ctx.save();
    ctx.fillStyle = CONFIG.overlayMarkerColor;
    const r = CONFIG.overlayMarkerSize;
    for (const f of tfData.field){
      const pt = {x:f.base.x + f.diff.x, y:f.base.y + f.diff.y};
      ctx.beginPath(); ctx.arc(pt.x, pt.y, r, 0, Math.PI*2); ctx.fill();
    }
    ctx.restore();
  }
}

function drawTriangulatedMesh(sLm){
  if (!overlayReady || !overlayLandmarks || !delaunay) return drawDeformedOverlay(sLm); // fallback
  const destPts = sLm.map(p=>({x:p.x*canvas.width, y:p.y*canvas.height}));
  const srcPts = overlayLandmarks.map(p=>({x:p.x*overlayImg.width, y:p.y*overlayImg.height}));
  
  // Compute face hull for filtering triangles
  const hull = computeFaceHull(sLm);
  const hullSet = new Set(hull.map((p,i) => {
    // Find closest landmark to each hull point
    let minDist = Infinity, closestIdx = -1;
    for (let j=0; j<destPts.length; j++){
      const dist = Math.hypot(destPts[j].x - p.x, destPts[j].y - p.y);
      if (dist < minDist) { minDist = dist; closestIdx = j; }
    }
    return closestIdx;
  }));

  ctx.save();
  ctx.globalAlpha = CONFIG.overlayAlpha;
  for (let i=0; i<triangles.length; i+=3){
    const s0 = triangles[i], s1 = triangles[i+1], s2 = triangles[i+2];
    
    // Only render triangles where at least 2 vertices are part of the face hull
    const onHull = [s0,s1,s2].filter(idx => hullSet.has(idx)).length;
    if (onHull < 2) continue;
    
    const srcTri = [srcPts[s0], srcPts[s1], srcPts[s2]];
    const dstTri = [destPts[s0], destPts[s1], destPts[s2]];
    
    // Skip degenerate triangles
    const area = Math.abs((dstTri[1].x-dstTri[0].x)*(dstTri[2].y-dstTri[0].y) - (dstTri[2].x-dstTri[0].x)*(dstTri[1].y-dstTri[0].y));
    if (area < 10) continue;
    
    drawTexturedTriangle(ctx, overlayImg, srcTri, dstTri);
  }
  ctx.restore();

  if (CONFIG.drawWireframe){
    tctx.save();
    tctx.strokeStyle = CONFIG.wireframeColor;
    tctx.lineWidth = 1;
    tctx.beginPath();
    delaunay.render(tctx);
    tctx.stroke();
    tctx.restore();
  }
}

function onResults(results) {
  const now = performance.now();
  const dt = now - lastFrameTime;
  lastFrameTime = now;
  const instFPS = 1000 / dt;
  fpsEMA = fpsEMA ? fpsEMA * 0.9 + instFPS * 0.1 : instFPS;

  tctx.clearRect(0,0,trackCanvas.width,trackCanvas.height);
  tctx.drawImage(results.image, 0, 0, trackCanvas.width, trackCanvas.height);
  ctx.clearRect(0,0,canvas.width,canvas.height);
  // draw base video also on output canvas
  ctx.drawImage(results.image, 0, 0, canvas.width, canvas.height);
  if (results.multiFaceLandmarks && results.multiFaceLandmarks.length) {
    const lm = results.multiFaceLandmarks[0];
    smoothLandmarks = smooth(lm, smoothLandmarks, CONFIG.smoothing);
    if (CONFIG.drawLandmarks && smoothLandmarks) {
      tctx.save();
      tctx.fillStyle = CONFIG.landmarkColor;
      const r = CONFIG.landmarkSize;
      for (let i = 0; i < smoothLandmarks.length; i++) {
        const p = smoothLandmarks[i];
        const x = p.x * trackCanvas.width;
        const y = p.y * trackCanvas.height;
        tctx.beginPath(); tctx.arc(x, y, r, 0, Math.PI*2); tctx.fill();
      }
      tctx.restore();
    }
    if (overlayReady && smoothLandmarks) {
      if (CONFIG.useDelaunayMesh){
        drawTriangulatedMesh(smoothLandmarks);
      } else if (CONFIG.useMeshDeform){
        drawDeformedOverlay(smoothLandmarks);
      } else {
        drawOverlay(smoothLandmarks);
      }
    }
  }
  debugEl.textContent = `FPS: ${fpsEMA.toFixed(1)}`;
}

async function init() {
  const faceMesh = new FaceMesh({locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/face_mesh/${file}`});
  faceMesh.setOptions({
    maxNumFaces: 1,
    refineLandmarks: true,
    minDetectionConfidence: 0.5,
    minTrackingConfidence: 0.5
  });
  faceMesh.onResults(onResults);

  // Use MediaPipe Camera helper for consistent frame delivery
  const camera = new Camera(videoEl, {
    onFrame: async () => {
      await faceMesh.send({image: videoEl});
    },
    width: CONFIG.canvasSize.w,
    height: CONFIG.canvasSize.h
  });
  camera.start();
}

init();
