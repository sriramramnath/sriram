// Advanced hand detector using MediaPipe Hands
export class HandDetector {
    constructor(options = {}) {
        this.maxHands = options.maxHands || 1;
        this.minDetectionConfidence = options.minDetectionConfidence || 0.7;
        this.minTrackingConfidence = options.minTrackingConfidence || 0.5;
        this.model = null;
        this.isModelLoaded = false;
    }

    async loadModel() {
        if (this.isModelLoaded) return;
        
        try {
            // Load MediaPipe Hands
            const base = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.0';
            const modelURL = 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';
            
            const mp = await import(base);
            const { FilesetResolver, HandLandmarker } = mp;
            
            const filesetResolver = await FilesetResolver.forVisionTasks(base + '/wasm');
            
            this.model = await HandLandmarker.createFromOptions(filesetResolver, {
                baseOptions: { 
                    modelAssetPath: modelURL,
                    delegate: 'GPU' // Use GPU acceleration when available
                },
                runningMode: 'VIDEO',
                numHands: this.maxHands,
                minHandDetectionConfidence: this.minDetectionConfidence,
                minHandPresenceConfidence: this.minDetectionConfidence,
                minTrackingConfidence: this.minTrackingConfidence
            });
            
            this.isModelLoaded = true;
            console.log('HandDetector: Model loaded successfully');
        } catch (error) {
            console.error('HandDetector: Failed to load model', error);
            throw new Error(`Failed to load hand detection model: ${error.message}`);
        }
    }

    async detectHands(videoElement) {
        if (!this.model || !this.isModelLoaded) {
            console.warn('HandDetector: Model not loaded');
            return [];
        }

        if (!videoElement || videoElement.videoWidth === 0 || videoElement.videoHeight === 0) {
            return [];
        }

        try {
            const timestamp = performance.now();
            const result = this.model.detectForVideo(videoElement, timestamp);
            
            if (!result || !result.landmarks || result.landmarks.length === 0) {
                return [];
            }

            const hands = [];
            for (let i = 0; i < result.landmarks.length; i++) {
                const landmarks = result.landmarks[i];
                const handedness = result.handednesses[i];
                
                const keypoints = landmarks.map((landmark, index) => ({
                    x: landmark.x,
                    y: landmark.y,
                    z: landmark.z,
                    name: HandDetector.LANDMARK_NAMES[index],
                    index: index
                }));

                hands.push({
                    keypoints,
                    handedness: handedness[0].categoryName, // 'Left' or 'Right'
                    score: handedness[0].score
                });
            }

            return hands;
        } catch (error) {
            console.error('HandDetector: Detection error', error);
            return [];
        }
    }

    // Get specific landmark by name
    getLandmark(hand, landmarkName) {
        return hand.keypoints.find(kp => kp.name === landmarkName);
    }

    // Calculate distance between two landmarks
    calculateDistance(landmark1, landmark2) {
        if (!landmark1 || !landmark2) return Infinity;
        
        const dx = landmark1.x - landmark2.x;
        const dy = landmark1.y - landmark2.y;
        const dz = (landmark1.z || 0) - (landmark2.z || 0);
        
        return Math.sqrt(dx * dx + dy * dy + dz * dz);
    }

    // Get finger tip positions
    getFingerTips(hand) {
        return {
            thumb: this.getLandmark(hand, 'thumb_tip'),
            index: this.getLandmark(hand, 'index_finger_tip'),
            middle: this.getLandmark(hand, 'middle_finger_tip'),
            ring: this.getLandmark(hand, 'ring_finger_tip'),
            pinky: this.getLandmark(hand, 'pinky_finger_tip')
        };
    }

    // Check if fingers are extended
    getFingersExtended(hand) {
        const tips = this.getFingerTips(hand);
        const mcp = {
            thumb: this.getLandmark(hand, 'thumb_mcp'),
            index: this.getLandmark(hand, 'index_finger_mcp'),
            middle: this.getLandmark(hand, 'middle_finger_mcp'),
            ring: this.getLandmark(hand, 'ring_finger_mcp'),
            pinky: this.getLandmark(hand, 'pinky_finger_mcp')
        };

        const wrist = this.getLandmark(hand, 'wrist');
        
        return {
            thumb: this.calculateDistance(tips.thumb, wrist) > this.calculateDistance(mcp.thumb, wrist),
            index: this.calculateDistance(tips.index, wrist) > this.calculateDistance(mcp.index, wrist),
            middle: this.calculateDistance(tips.middle, wrist) > this.calculateDistance(mcp.middle, wrist),
            ring: this.calculateDistance(tips.ring, wrist) > this.calculateDistance(mcp.ring, wrist),
            pinky: this.calculateDistance(tips.pinky, wrist) > this.calculateDistance(mcp.pinky, wrist)
        };
    }

    // Normalize coordinates to canvas space
    normalizeToCanvas(landmark, canvasWidth, canvasHeight) {
        return {
            x: landmark.x * canvasWidth,
            y: landmark.y * canvasHeight,
            z: landmark.z
        };
    }

    // Check if model is ready
    isReady() {
        return this.isModelLoaded && this.model !== null;
    }
}

// MediaPipe hand landmark names (21 landmarks)
HandDetector.LANDMARK_NAMES = [
    'wrist',
    'thumb_cmc', 'thumb_mcp', 'thumb_ip', 'thumb_tip',
    'index_finger_mcp', 'index_finger_pip', 'index_finger_dip', 'index_finger_tip',
    'middle_finger_mcp', 'middle_finger_pip', 'middle_finger_dip', 'middle_finger_tip',
    'ring_finger_mcp', 'ring_finger_pip', 'ring_finger_dip', 'ring_finger_tip',
    'pinky_finger_mcp', 'pinky_finger_pip', 'pinky_finger_dip', 'pinky_finger_tip'
];

// Hand connections for drawing skeleton
HandDetector.HAND_CONNECTIONS = [
    // Thumb
    [0, 1], [1, 2], [2, 3], [3, 4],
    // Index finger
    [0, 5], [5, 6], [6, 7], [7, 8],
    // Middle finger
    [0, 9], [9, 10], [10, 11], [11, 12],
    // Ring finger
    [0, 13], [13, 14], [14, 15], [15, 16],
    // Pinky
    [0, 17], [17, 18], [18, 19], [19, 20],
    // Palm
    [5, 9], [9, 13], [13, 17]
];
