// Advanced gesture recognition system
export class GestureController {
    constructor() {
        this.previousState = null;
        this.gestureHistory = [];
        this.maxHistoryLength = 10;
        this.gestureThresholds = {
            pinchDistance: 0.04,
            threePinchDistance: 0.05,
            palmSpreadDistance: 0.25,
            okGestureDistance: 0.03
        };
        
        // Gesture event flags
        this.gestureEvents = {
            justPinched: false,
            justThreePinch: false,
            justDoublePalm: false,
            justOkGesture: false,
            justFist: false
        };
        
        // Timing for gesture detection
        this.lastPalmTime = 0;
        this.lastOkTime = 0;
        this.palmDoubleClickDelay = 800; // ms
        this.okDoubleClickDelay = 600; // ms
        
        // Smoothing
        this.smoothingFactor = 0.7;
        this.previousDistances = new Map();
    }

    update(hand) {
        // Reset gesture events
        Object.keys(this.gestureEvents).forEach(key => {
            this.gestureEvents[key] = false;
        });

        if (!hand || !hand.keypoints) {
            this.previousState = null;
            return this.gestureEvents;
        }

        const currentState = this.analyzeHandState(hand);
        this.detectGestureEvents(currentState);
        
        // Update history
        this.gestureHistory.push(currentState);
        if (this.gestureHistory.length > this.maxHistoryLength) {
            this.gestureHistory.shift();
        }
        
        this.previousState = currentState;
        return this.gestureEvents;
    }

    analyzeHandState(hand) {
        const landmarks = this.extractKeyLandmarks(hand);
        const distances = this.calculateKeyDistances(landmarks);
        const fingersExtended = this.detectExtendedFingers(hand);
        
        return {
            landmarks,
            distances,
            fingersExtended,
            isPinch: distances.indexThumb < this.gestureThresholds.pinchDistance,
            isThreePinch: distances.indexThumb < this.gestureThresholds.pinchDistance && 
                          distances.middleThumb < this.gestureThresholds.threePinchDistance,
            isOpenPalm: this.isOpenPalmGesture(fingersExtended, distances),
            isOkGesture: this.isOkGesture(distances, fingersExtended),
            isFist: this.isFistGesture(fingersExtended),
            isPointingIndex: this.isPointingGesture(fingersExtended),
            timestamp: performance.now()
        };
    }

    extractKeyLandmarks(hand) {
        const getLandmark = (name) => hand.keypoints.find(kp => kp.name === name);
        
        return {
            wrist: getLandmark('wrist'),
            thumbTip: getLandmark('thumb_tip'),
            thumbMcp: getLandmark('thumb_mcp'),
            indexTip: getLandmark('index_finger_tip'),
            indexMcp: getLandmark('index_finger_mcp'),
            middleTip: getLandmark('middle_finger_tip'),
            middleMcp: getLandmark('middle_finger_mcp'),
            ringTip: getLandmark('ring_finger_tip'),
            ringMcp: getLandmark('ring_finger_mcp'),
            pinkyTip: getLandmark('pinky_finger_tip'),
            pinkyMcp: getLandmark('pinky_finger_mcp')
        };
    }

    calculateKeyDistances(landmarks) {
        const smoothDistance = (key, newDistance) => {
            if (this.previousDistances.has(key)) {
                const prev = this.previousDistances.get(key);
                newDistance = prev * this.smoothingFactor + newDistance * (1 - this.smoothingFactor);
            }
            this.previousDistances.set(key, newDistance);
            return newDistance;
        };

        return {
            indexThumb: smoothDistance('indexThumb', 
                this.distance3D(landmarks.indexTip, landmarks.thumbTip)),
            middleThumb: smoothDistance('middleThumb', 
                this.distance3D(landmarks.middleTip, landmarks.thumbTip)),
            thumbPinky: smoothDistance('thumbPinky', 
                this.distance3D(landmarks.thumbTip, landmarks.pinkyTip)),
            indexMiddle: smoothDistance('indexMiddle', 
                this.distance3D(landmarks.indexTip, landmarks.middleTip))
        };
    }

    detectExtendedFingers(hand) {
        const landmarks = this.extractKeyLandmarks(hand);
        const wrist = landmarks.wrist;
        
        if (!wrist) return { thumb: false, index: false, middle: false, ring: false, pinky: false };

        // Simple extension detection based on distance from wrist
        return {
            thumb: this.distance3D(landmarks.thumbTip, wrist) > 
                   this.distance3D(landmarks.thumbMcp, wrist) * 1.2,
            index: this.distance3D(landmarks.indexTip, wrist) > 
                   this.distance3D(landmarks.indexMcp, wrist) * 1.3,
            middle: this.distance3D(landmarks.middleTip, wrist) > 
                    this.distance3D(landmarks.middleMcp, wrist) * 1.3,
            ring: this.distance3D(landmarks.ringTip, wrist) > 
                  this.distance3D(landmarks.ringMcp, wrist) * 1.3,
            pinky: this.distance3D(landmarks.pinkyTip, wrist) > 
                   this.distance3D(landmarks.pinkyMcp, wrist) * 1.3
        };
    }

    detectGestureEvents(currentState) {
        if (!this.previousState) return;

        const now = performance.now();

        // Pinch gesture detection
        if (currentState.isPinch && !this.previousState.isPinch) {
            this.gestureEvents.justPinched = true;
        }

        // Three finger pinch (for eraser toggle)
        if (currentState.isThreePinch && !this.previousState.isThreePinch) {
            this.gestureEvents.justThreePinch = true;
        }

        // Open palm double-tap detection (for clear)
        if (currentState.isOpenPalm) {
            if (now - this.lastPalmTime < this.palmDoubleClickDelay) {
                this.gestureEvents.justDoublePalm = true;
            }
            this.lastPalmTime = now;
        }

        // OK gesture detection (for undo)
        if (currentState.isOkGesture && !this.previousState.isOkGesture) {
            this.gestureEvents.justOkGesture = true;
        }

        // Fist gesture detection
        if (currentState.isFist && !this.previousState.isFist) {
            this.gestureEvents.justFist = true;
        }
    }

    isOpenPalmGesture(fingersExtended, distances) {
        const extendedCount = Object.values(fingersExtended).filter(Boolean).length;
        return extendedCount >= 4 && distances.thumbPinky > this.gestureThresholds.palmSpreadDistance;
    }

    isOkGesture(distances, fingersExtended) {
        return distances.indexThumb < this.gestureThresholds.okGestureDistance &&
               fingersExtended.middle && fingersExtended.ring && fingersExtended.pinky;
    }

    isFistGesture(fingersExtended) {
        const extendedCount = Object.values(fingersExtended).filter(Boolean).length;
        return extendedCount <= 1;
    }

    isPointingGesture(fingersExtended) {
        return fingersExtended.index && 
               !fingersExtended.middle && 
               !fingersExtended.ring && 
               !fingersExtended.pinky;
    }

    distance3D(point1, point2) {
        if (!point1 || !point2) return Infinity;
        
        const dx = point1.x - point2.x;
        const dy = point1.y - point2.y;
        const dz = (point1.z || 0) - (point2.z || 0);
        
        return Math.sqrt(dx * dx + dy * dy + dz * dz);
    }

    // Get current gesture state
    getCurrentGesture() {
        if (!this.previousState) return 'none';
        
        if (this.previousState.isThreePinch) return 'three_pinch';
        if (this.previousState.isPinch) return 'pinch';
        if (this.previousState.isOpenPalm) return 'open_palm';
        if (this.previousState.isOkGesture) return 'ok';
        if (this.previousState.isFist) return 'fist';
        if (this.previousState.isPointingIndex) return 'pointing';
        
        return 'relaxed';
    }

    // Get gesture confidence based on consistency
    getGestureConfidence() {
        if (this.gestureHistory.length < 3) return 0;
        
        const recentGestures = this.gestureHistory.slice(-3);
        const currentGesture = this.getCurrentGesture();
        
        const consistentFrames = recentGestures.filter(state => {
            if (currentGesture === 'pinch') return state.isPinch;
            if (currentGesture === 'three_pinch') return state.isThreePinch;
            if (currentGesture === 'open_palm') return state.isOpenPalm;
            if (currentGesture === 'ok') return state.isOkGesture;
            if (currentGesture === 'fist') return state.isFist;
            if (currentGesture === 'pointing') return state.isPointingIndex;
            return true;
        }).length;
        
        return consistentFrames / recentGestures.length;
    }

    // Reset gesture state
    reset() {
        this.previousState = null;
        this.gestureHistory = [];
        this.previousDistances.clear();
        Object.keys(this.gestureEvents).forEach(key => {
            this.gestureEvents[key] = false;
        });
    }
}
