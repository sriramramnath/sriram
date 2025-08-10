// Basic gesture state machine for custom controls
export class GestureController {
  constructor() {
    this.prev = null;
    this.justThreeFingerPinch = false;
    this.justDoublePalm = false; // placeholder for open palm double event
    this._lastPalmTime = 0;
  }
  update(hand) {
    this.justThreeFingerPinch = false;
    this.justDoublePalm = false;
    if (!hand) return;
    const ks = name => hand.keypoints.find(k => k.name === name);
    const thumb = ks('thumb_tip');
    const index = ks('index_finger_tip');
    const middle = ks('middle_finger_tip');
    const ring = ks('ring_finger_tip');
    const pinky = ks('pinky_finger_tip');
    if (!thumb || !index) return;

    const pinch = dist(thumb, index) < 0.045;
    const pinch3 = pinch && middle && dist(thumb, middle) < 0.05;
    if (pinch3 && !(this.prev && this.prev.pinch3)) {
      this.justThreeFingerPinch = true; // toggle eraser
    }

    // Simple open palm detection: spread fingers (distance between thumb & pinky large)
    const spread = pinky && dist(thumb, pinky) > 0.35; // heuristic
    if (spread) {
      const now = performance.now();
      if (now - this._lastPalmTime < 500) {
        this.justDoublePalm = true; // trigger clear
      }
      this._lastPalmTime = now;
    }

    this.prev = { pinch, pinch3 };
  }
}
function dist(a,b) { const dx=a.x-b.x, dy=a.y-b.y, dz=(a.z||0)-(b.z||0); return Math.sqrt(dx*dx+dy*dy+dz*dz); }
