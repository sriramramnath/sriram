import { HandDetector } from './handDetector.js';
import { GestureController } from './gestures.js';

const video = document.getElementById('video');
const drawCanvas = document.getElementById('drawCanvas');
const overlay = document.getElementById('overlay');
const statusEl = document.getElementById('status');

const ctx = drawCanvas.getContext('2d');
const octx = overlay.getContext('2d');

let drawing = false;
let lastPoint = null;
let brushColor = document.getElementById('colorPicker').value;
let brushSize = +document.getElementById('brushSize').value;
let erasing = false;

const paths = []; // { points:[{x,y}], color, size, erase }
let undone = [];

function resize() {
  const w = overlay.clientWidth;
  const h = overlay.clientHeight;
  [drawCanvas, overlay].forEach(c => { c.width = w; c.height = h; });
}
window.addEventListener('resize', resize);
resize();

// UI events
const brushSizeInput = document.getElementById('brushSize');
brushSizeInput.addEventListener('input', e => { brushSize = +e.target.value; });

document.getElementById('colorPicker').addEventListener('input', e => { brushColor = e.target.value; });

document.getElementById('eraserBtn').addEventListener('click', () => toggleEraser());
document.getElementById('clearBtn').addEventListener('click', () => clearCanvas());
document.getElementById('undoBtn').addEventListener('click', () => undo());
document.getElementById('redoBtn').addEventListener('click', () => redo());
document.getElementById('downloadBtn').addEventListener('click', () => downloadImage());

function toggleEraser(force) {
  erasing = force !== undefined ? force : !erasing;
  document.getElementById('eraserBtn').classList.toggle('tool-active', erasing);
}
function clearCanvas() {
  ctx.clearRect(0,0,drawCanvas.width, drawCanvas.height);
  paths.length = 0; undone.length = 0;
}
function undo() {
  if (!paths.length) return; undone.push(paths.pop()); redraw();
}
function redo() { if (!undone.length) return; paths.push(undone.pop()); redraw(); }
function redraw() {
  ctx.clearRect(0,0,drawCanvas.width, drawCanvas.height);
  for (const p of paths) drawPath(p);
}
function downloadImage() {
  const a = document.createElement('a');
  a.download = 'hand-draw.png';
  a.href = drawCanvas.toDataURL('image/png');
  a.click();
}

function drawPath(p) {
  if (p.points.length < 2) return;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (p.erase) {
    ctx.globalCompositeOperation = 'destination-out';
    ctx.strokeStyle = 'rgba(0,0,0,1)';
  } else {
    ctx.globalCompositeOperation = 'source-over';
    ctx.strokeStyle = p.color;
  }
  ctx.lineWidth = p.size;
  ctx.beginPath();
  ctx.moveTo(p.points[0].x, p.points[0].y);
  for (let i=1;i<p.points.length;i++) ctx.lineTo(p.points[i].x, p.points[i].y);
  ctx.stroke();
  ctx.restore();
}

// Hand + gesture
const detector = new HandDetector({ maxHands: 1 });
const gestures = new GestureController();

async function init() {
  try {
    await setupCamera();
    statusEl.textContent = 'Camera ready. Loading model...';
    await detector.load();
    statusEl.textContent = 'Ready';
    requestAnimationFrame(loop);
  } catch (e) {
    console.error(e);
    statusEl.textContent = 'Error: ' + e.message;
  }
}

async function setupCamera() {
  const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } }, audio:false });
  video.srcObject = stream;
  await video.play();
}

function normLandmarkToCanvas(lm) {
  return { x: lm.x * overlay.width, y: lm.y * overlay.height };
}

function loop() {
  requestAnimationFrame(loop);
  if (!video.videoWidth) return;
  octx.clearRect(0,0,overlay.width, overlay.height);
  detector.estimateHands(video).then(hands => {
    if (!hands || !hands.length) { drawing = false; lastPoint = null; return; }
    const hand = hands[0];
    // draw keypoints overlay
    octx.fillStyle = '#0ff';
    for (const lm of hand.keypoints) {
      const p = normLandmarkToCanvas(lm);
      octx.beginPath(); octx.arc(p.x, p.y, 3, 0, Math.PI*2); octx.fill();
    }

    const indexTip = hand.keypoints.find(k => k.name === 'index_finger_tip');
    const thumbTip = hand.keypoints.find(k => k.name === 'thumb_tip');
    const middleTip = hand.keypoints.find(k => k.name === 'middle_finger_tip');
    if (!indexTip || !thumbTip) return;
    const pt = normLandmarkToCanvas(indexTip);

    const isPinch = distance(indexTip, thumbTip) < 0.045; // model space threshold
    const isThreePinch = isPinch && middleTip && distance(middleTip, thumbTip) < 0.05;

    gestures.update(hand);

    if (gestures.justThreeFingerPinch) {
      toggleEraser();
    }
    if (gestures.justDoublePalm) {
      clearCanvas();
    }

    if (isPinch && !isThreePinch) {
      if (!drawing) {
        drawing = true;
        lastPoint = pt;
        paths.push({ points:[pt], color: brushColor, size: brushSize, erase: erasing });
        undone.length = 0;
      } else {
        const path = paths[paths.length -1];
        path.points.push(pt);
        // incremental draw
        drawPath(path);
      }
    } else {
      drawing = false;
      lastPoint = null;
    }
  }).catch(err => console.error(err));
}

function distance(a, b) {
  const dx = a.x - b.x, dy = a.y - b.y, dz = (a.z||0) - (b.z||0); return Math.sqrt(dx*dx + dy*dy + dz*dz);
}

init();
