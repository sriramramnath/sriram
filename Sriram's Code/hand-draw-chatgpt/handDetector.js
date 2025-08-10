// Simple wrapper around MediaPipe Hands via @mediapipe/tasks-vision (WebAssembly)
// For simplicity we dynamically load the bundle from CDN.

export class HandDetector {
  constructor(opts={}) { this.maxHands = opts.maxHands || 1; this.model = null; }
  async load() {
    if (this.model) return;
    const base = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.0';
    const modelURL = 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';
    const mp = await import(base);
    const { FilesetResolver, HandLandmarker } = mp;
    const filesetResolver = await FilesetResolver.forVisionTasks(base + '/wasm');
    this.model = await HandLandmarker.createFromOptions(filesetResolver, {
      baseOptions: { modelAssetPath: modelURL },
      runningMode: 'VIDEO',
      numHands: this.maxHands,
    });
  }
  async estimateHands(videoEl) {
    if (!this.model) return [];
    const now = performance.now();
    const result = this.model.detectForVideo(videoEl, now);
    if (!result || !result.handednesses || !result.landmarks) return [];
    const hands = [];
    for (let i=0;i<result.landmarks.length;i++) {
      const lms = result.landmarks[i];
      const keypoints = lms.map((lm, idx) => ({ x: lm.x, y: lm.y, z: lm.z, name: HandDetector.LANDMARK_NAMES[idx] }));
      hands.push({ keypoints });
    }
    return hands;
  }
  _ensureScripts(url) { // kept for potential future use (no longer needed for current import)
    if (document.querySelector('script[data-hd-src="'+url+'"]')) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = url; s.async = true; s.dataset.hdSrc = url;
      s.onload = () => resolve();
      s.onerror = () => reject(new Error('Failed to load '+url));
      document.head.appendChild(s);
    });
  }
}
HandDetector.LANDMARK_NAMES = [
  'wrist',
  'thumb_cmc','thumb_mcp','thumb_ip','thumb_tip',
  'index_finger_mcp','index_finger_pip','index_finger_dip','index_finger_tip',
  'middle_finger_mcp','middle_finger_pip','middle_finger_dip','middle_finger_tip',
  'ring_finger_mcp','ring_finger_pip','ring_finger_dip','ring_finger_tip',
  'pinky_finger_mcp','pinky_finger_pip','pinky_finger_dip','pinky_finger_tip'
];
