// MediaPipe Hand Tracking Wireframe Visualization
class HandTracker {
    constructor() {
        this.video = document.getElementById('video');
        this.canvas = document.getElementById('canvas');
        this.ctx = this.canvas.getContext('2d');
        this.status = document.getElementById('status');
        this.landmarkCount = document.getElementById('landmarkCount');
        
        // Controls
        this.pointSizeSlider = document.getElementById('pointSize');
        this.lineWidthSlider = document.getElementById('lineWidth');
        this.showPointsCheck = document.getElementById('showPoints');
        this.showConnectionsCheck = document.getElementById('showConnections');
        this.showLabelsCheck = document.getElementById('showLabels');
        
        this.handDetector = null;
        this.isModelLoaded = false;
        this.animationId = null;
        
        // Hand landmark connections (MediaPipe format)
        this.handConnections = [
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
        
        // Landmark names for labeling
        this.landmarkNames = [
            'wrist',
            'thumb_cmc', 'thumb_mcp', 'thumb_ip', 'thumb_tip',
            'index_mcp', 'index_pip', 'index_dip', 'index_tip',
            'middle_mcp', 'middle_pip', 'middle_dip', 'middle_tip',
            'ring_mcp', 'ring_pip', 'ring_dip', 'ring_tip',
            'pinky_mcp', 'pinky_pip', 'pinky_dip', 'pinky_tip'
        ];
        
        this.init();
    }
    
    async init() {
        try {
            await this.setupCamera();
            await this.loadHandDetector();
            this.startTracking();
            this.status.textContent = 'Ready! Show your hands to the camera';
        } catch (error) {
            console.error('Initialization error:', error);
            this.status.textContent = `Error: ${error.message}`;
        }
    }
    
    async setupCamera() {
        this.status.textContent = 'Setting up camera...';
        
        try {
            const stream = await navigator.mediaDevices.getUserMedia({
                video: {
                    width: 640,
                    height: 480,
                    facingMode: 'user'
                }
            });
            
            this.video.srcObject = stream;
            
            return new Promise((resolve) => {
                this.video.addEventListener('loadedmetadata', () => {
                    resolve();
                });
            });
        } catch (error) {
            throw new Error('Failed to access camera. Please ensure camera permissions are granted.');
        }
    }
    
    async loadHandDetector() {
        this.status.textContent = 'Loading MediaPipe hand detection model...';
        
        try {
            // Load MediaPipe Tasks Vision
            const base = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.0';
            const modelURL = 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';
            
            const mp = await import(base);
            const { FilesetResolver, HandLandmarker } = mp;
            
            const filesetResolver = await FilesetResolver.forVisionTasks(base + '/wasm');
            
            this.handDetector = await HandLandmarker.createFromOptions(filesetResolver, {
                baseOptions: {
                    modelAssetPath: modelURL,
                    delegate: 'GPU'
                },
                runningMode: 'VIDEO',
                numHands: 2, // Detect up to 2 hands
                minHandDetectionConfidence: 0.5,
                minHandPresenceConfidence: 0.5,
                minTrackingConfidence: 0.5
            });
            
            this.isModelLoaded = true;
        } catch (error) {
            throw new Error('Failed to load hand detection model');
        }
    }
    
    startTracking() {
        const track = () => {
            if (this.isModelLoaded && this.video.videoWidth > 0) {
                this.detectHands();
            }
            this.animationId = requestAnimationFrame(track);
        };
        
        track();
    }
    
    detectHands() {
        try {
            const timestamp = performance.now();
            const results = this.handDetector.detectForVideo(this.video, timestamp);
            
            // Clear canvas
            this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
            
            let totalLandmarks = 0;
            
            if (results.landmarks && results.landmarks.length > 0) {
                results.landmarks.forEach((handLandmarks, handIndex) => {
                    totalLandmarks += handLandmarks.length;
                    this.drawHand(handLandmarks, handIndex);
                });
                
                this.landmarkCount.textContent = `Hands detected: ${results.landmarks.length} | Total landmarks: ${totalLandmarks}`;
            } else {
                this.landmarkCount.textContent = 'No hands detected';
            }
            
        } catch (error) {
            console.error('Detection error:', error);
        }
    }
    
    drawHand(landmarks, handIndex) {
        const pointSize = parseInt(this.pointSizeSlider.value);
        const lineWidth = parseInt(this.lineWidthSlider.value);
        const showPoints = this.showPointsCheck.checked;
        const showConnections = this.showConnectionsCheck.checked;
        const showLabels = this.showLabelsCheck.checked;
        
        // Convert normalized coordinates to canvas coordinates
        const canvasLandmarks = landmarks.map(landmark => ({
            x: landmark.x * this.canvas.width,
            y: landmark.y * this.canvas.height,
            z: landmark.z
        }));
        
        // Different colors for different hands
        const handColors = [
            { main: '#00FF00', secondary: '#00AA00' }, // Green for first hand
            { main: '#00AAFF', secondary: '#0077AA' }  // Blue for second hand
        ];
        
        const colors = handColors[handIndex % handColors.length];
        
        // Draw connections (wireframe)
        if (showConnections) {
            this.ctx.strokeStyle = colors.main;
            this.ctx.lineWidth = lineWidth;
            this.ctx.lineCap = 'round';
            
            this.handConnections.forEach(([startIdx, endIdx]) => {
                const startPoint = canvasLandmarks[startIdx];
                const endPoint = canvasLandmarks[endIdx];
                
                if (startPoint && endPoint) {
                    this.ctx.beginPath();
                    this.ctx.moveTo(startPoint.x, startPoint.y);
                    this.ctx.lineTo(endPoint.x, endPoint.y);
                    this.ctx.stroke();
                }
            });
        }
        
        // Draw landmark points
        if (showPoints) {
            canvasLandmarks.forEach((landmark, index) => {
                // Different colors for different types of landmarks
                let pointColor = colors.main;
                
                // Fingertips get special highlighting
                if ([4, 8, 12, 16, 20].includes(index)) {
                    pointColor = '#FF4444'; // Red for fingertips
                } else if (index === 0) {
                    pointColor = '#FFAA00'; // Orange for wrist
                }
                
                this.ctx.fillStyle = pointColor;
                this.ctx.beginPath();
                this.ctx.arc(landmark.x, landmark.y, pointSize, 0, 2 * Math.PI);
                this.ctx.fill();
                
                // Add border to points
                this.ctx.strokeStyle = '#FFFFFF';
                this.ctx.lineWidth = 1;
                this.ctx.stroke();
                
                // Draw labels if enabled
                if (showLabels && this.landmarkNames[index]) {
                    this.ctx.fillStyle = '#FFFFFF';
                    this.ctx.font = '10px Arial';
                    this.ctx.fillText(
                        this.landmarkNames[index], 
                        landmark.x + pointSize + 2, 
                        landmark.y - pointSize - 2
                    );
                }
            });
        }
        
        // Draw hand index
        if (canvasLandmarks[0]) {
            this.ctx.fillStyle = colors.main;
            this.ctx.font = 'bold 16px Arial';
            this.ctx.fillText(
                `Hand ${handIndex + 1}`, 
                canvasLandmarks[0].x - 30, 
                canvasLandmarks[0].y - 20
            );
        }
    }
    
    destroy() {
        if (this.animationId) {
            cancelAnimationFrame(this.animationId);
        }
        
        if (this.video.srcObject) {
            this.video.srcObject.getTracks().forEach(track => track.stop());
        }
        
        if (this.handDetector) {
            this.handDetector.close();
        }
    }
}

// Initialize when page loads
document.addEventListener('DOMContentLoaded', () => {
    const tracker = new HandTracker();
    
    // Cleanup on page unload
    window.addEventListener('beforeunload', () => {
        tracker.destroy();
    });
});
