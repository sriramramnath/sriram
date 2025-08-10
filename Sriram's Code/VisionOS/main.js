// Vision OS - Hand Controlled Interface
class VisionOS {
    constructor() {
        this.video = document.getElementById('video');
        this.canvas = document.getElementById('canvas');
        this.ctx = this.canvas.getContext('2d');
        this.status = document.getElementById('status');
        this.gestureIndicator = document.getElementById('gestureIndicator');
        this.eyeIndicator = document.getElementById('eyeIndicator');
        this.handCursor = document.getElementById('handCursor');
        
        this.handDetector = null;
        this.faceDetector = null;
        this.isHandModelLoaded = false;
        this.isFaceModelLoaded = false;
        this.animationId = null;
        
        // Vision OS state
        this.currentGesture = 'none';
        this.isPinching = false;
        this.cursorPosition = { x: 0, y: 0 };
        this.eyePosition = { x: 0, y: 0 };
        this.gazeTarget = null;
        this.selectedElement = null;
        this.isDragging = false;
        this.dragOffset = { x: 0, y: 0 };
        
        // UI Elements
        this.windows = document.querySelectorAll('.floating-window');
        this.appIcons = document.querySelectorAll('.app-icon');
        this.dockIcons = document.querySelectorAll('.dock-icon');
        
        // Gesture detection settings
        this.pinchThreshold = 0.05;
        this.gestureHistory = [];
        this.maxGestureHistory = 5;
        this.gazeHistory = [];
        this.maxGazeHistory = 10;
        this.dwellTime = 0;
        this.dwellThreshold = 60; // frames for dwell activation
        
        this.init();
        this.setupEventListeners();
        this.initializeSettings();
        this.initializeMusicControls();
    }

    async init() {
        this.setupFullScreen();
        try {
            await this.setupCamera();
            await this.loadHandDetector();
            await this.loadFaceDetector();
            this.startTracking();
            this.status.textContent = 'Vision OS Ready - Use hand gestures and eye tracking to interact';
        } catch (error) {
            console.error('Initialization error:', error);
            this.status.textContent = `Error: ${error.message}`;
        }
    }

    setupFullScreen() {
        this.canvas.width = window.innerWidth;
        this.canvas.height = window.innerHeight;
        
        window.addEventListener('resize', () => {
            this.canvas.width = window.innerWidth;
            this.canvas.height = window.innerHeight;
        });
    }

    async setupCamera() {
        this.status.textContent = 'Setting up camera...';
        
        try {
            const stream = await navigator.mediaDevices.getUserMedia({
                video: {
                    width: { ideal: 1920 },
                    height: { ideal: 1080 },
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

    async loadFaceDetector() {
        this.status.textContent = 'Loading face detection model...';
        
        try {
            const base = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.0';
            const modelURL = 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';
            
            const mp = await import(base);
            const { FilesetResolver, FaceLandmarker } = mp;
            
            const filesetResolver = await FilesetResolver.forVisionTasks(base + '/wasm');
            
            this.faceDetector = await FaceLandmarker.createFromOptions(filesetResolver, {
                baseOptions: {
                    modelAssetPath: modelURL,
                    delegate: 'GPU'
                },
                runningMode: 'VIDEO',
                numFaces: 1,
                minFaceDetectionConfidence: 0.5,
                minFacePresenceConfidence: 0.5,
                minTrackingConfidence: 0.5,
                outputFacialTransformationMatrixes: true,
                outputFaceBlendshapes: true
            });
            
            this.isFaceModelLoaded = true;
            if (this.eyeIndicator) {
                this.eyeIndicator.style.display = 'block';
            }
        } catch (error) {
            console.warn('Face detection not available, continuing with hand tracking only');
            this.isFaceModelLoaded = false;
        }
    }

    async loadHandDetector() {
        this.status.textContent = 'Loading hand detection model...';
        
        try {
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
                numHands: 1,
                minHandDetectionConfidence: 0.7,
                minHandPresenceConfidence: 0.7,
                minTrackingConfidence: 0.7
            });
            
            this.isHandModelLoaded = true;
        } catch (error) {
            throw new Error('Failed to load hand detection model');
        }
    }

    startTracking() {
        const track = () => {
            if ((this.isHandModelLoaded || this.isFaceModelLoaded) && this.video.videoWidth > 0) {
                this.detectHandsAndFace();
            }
            this.animationId = requestAnimationFrame(track);
        };
        
        track();
    }

    detectHandsAndFace() {
        try {
            const timestamp = performance.now();
            
            this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
            
            let handResults = null;
            let faceResults = null;
            
            // Detect hands
            if (this.isHandModelLoaded) {
                handResults = this.handDetector.detectForVideo(this.video, timestamp);
            }
            
            // Detect face for eye tracking
            if (this.isFaceModelLoaded) {
                faceResults = this.faceDetector.detectForVideo(this.video, timestamp);
            }
            
            // Process face data for eye tracking
            if (faceResults && faceResults.faceLandmarks && faceResults.faceLandmarks.length > 0) {
                this.processEyeTracking(faceResults.faceLandmarks[0]);
            }
            
            // Process hand data
            if (handResults && handResults.landmarks && handResults.landmarks.length > 0) {
                this.processHandGestures(handResults.landmarks[0]);
                this.drawHandTracking(handResults.landmarks[0]);
            } else {
                this.hideCursor();
                this.gestureIndicator.textContent = '👋 Show your hands';
                this.currentGesture = 'none';
                this.isPinching = false;
            }
            
        } catch (error) {
            console.error('Detection error:', error);
        }
    }

    processEyeTracking(faceLandmarks) {
        // Eye landmarks: left eye (33, 7, 163, 144, 145, 153, 154, 155, 133, 173, 157, 158, 159, 160, 161, 246)
        // Right eye (362, 382, 381, 380, 374, 373, 390, 249, 263, 466, 388, 387, 386, 385, 384, 398)
        
        const leftEyeCenter = this.calculateEyeCenter(faceLandmarks, [33, 133, 157, 158, 159, 160, 161, 173]);
        const rightEyeCenter = this.calculateEyeCenter(faceLandmarks, [362, 263, 387, 386, 385, 384, 398, 466]);
        
        // Calculate gaze direction (simplified)
        const eyeCenter = {
            x: (leftEyeCenter.x + rightEyeCenter.x) / 2,
            y: (leftEyeCenter.y + rightEyeCenter.y) / 2
        };
        
        // Convert to screen coordinates (mirrored for front camera)
        this.eyePosition = {
            x: (1 - eyeCenter.x) * this.canvas.width,
            y: eyeCenter.y * this.canvas.height
        };
        
        // Update gaze target
        this.updateGazeTarget();
        
        // Draw eye tracking indicator
        this.drawEyeTracking();
    }

    calculateEyeCenter(landmarks, indices) {
        let x = 0, y = 0;
        indices.forEach(index => {
            x += landmarks[index].x;
            y += landmarks[index].y;
        });
        return {
            x: x / indices.length,
            y: y / indices.length
        };
    }

    updateGazeTarget() {
        // Smooth gaze tracking
        this.gazeHistory.push({...this.eyePosition});
        if (this.gazeHistory.length > this.maxGazeHistory) {
            this.gazeHistory.shift();
        }
        
        // Calculate smoothed gaze position
        const smoothedGaze = this.gazeHistory.reduce((acc, pos) => ({
            x: acc.x + pos.x,
            y: acc.y + pos.y
        }), {x: 0, y: 0});
        
        smoothedGaze.x /= this.gazeHistory.length;
        smoothedGaze.y /= this.gazeHistory.length;
        
        // Find element under gaze
        const gazedElement = this.getElementAtPosition(smoothedGaze.x, smoothedGaze.y);
        
        if (gazedElement === this.gazeTarget) {
            this.dwellTime++;
        } else {
            if (this.gazeTarget) {
                this.gazeTarget.classList.remove('gaze-focused');
            }
            this.gazeTarget = gazedElement;
            this.dwellTime = 0;
        }
        
        // Apply gaze focus
        if (this.gazeTarget) {
            this.gazeTarget.classList.add('gaze-focused');
            
            // Dwell activation
            if (this.dwellTime > this.dwellThreshold) {
                this.activateGazedElement();
                this.dwellTime = 0;
            }
        }
    }

    activateGazedElement() {
        if (this.gazeTarget && !this.isPinching) {
            // Simulate pinch activation for gaze
            if (this.gazeTarget.classList.contains('app-icon')) {
                this.openApp(this.gazeTarget.dataset.app);
            } else if (this.gazeTarget.classList.contains('dock-icon')) {
                this.handleDockAction(this.gazeTarget.dataset.app);
            }
        }
    }

    drawEyeTracking() {
        // Draw subtle gaze indicator
        if (this.gazeHistory.length > 0) {
            const smoothedGaze = this.gazeHistory.reduce((acc, pos) => ({
                x: acc.x + pos.x,
                y: acc.y + pos.y
            }), {x: 0, y: 0});
            
            smoothedGaze.x /= this.gazeHistory.length;
            smoothedGaze.y /= this.gazeHistory.length;
            
            // Draw gaze indicator
            this.ctx.fillStyle = 'rgba(255, 255, 255, 0.3)';
            this.ctx.beginPath();
            this.ctx.arc(smoothedGaze.x, smoothedGaze.y, 15, 0, 2 * Math.PI);
            this.ctx.fill();
            
            // Draw dwell progress
            if (this.gazeTarget && this.dwellTime > 0) {
                const progress = this.dwellTime / this.dwellThreshold;
                this.ctx.strokeStyle = 'rgba(255, 255, 255, 0.8)';
                this.ctx.lineWidth = 3;
                this.ctx.beginPath();
                this.ctx.arc(smoothedGaze.x, smoothedGaze.y, 20, -Math.PI/2, -Math.PI/2 + (2 * Math.PI * progress));
                this.ctx.stroke();
            }
        }
    }

    detectHands() {
        try {
            const timestamp = performance.now();
            const results = this.handDetector.detectForVideo(this.video, timestamp);
            
            this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
            
            if (results.landmarks && results.landmarks.length > 0) {
                const hand = results.landmarks[0];
                this.processHandGestures(hand);
                this.drawHandTracking(hand);
            } else {
                this.currentGesture = 'none';
                this.isPinching = false;
                this.hideCursor();
                this.gestureIndicator.textContent = '👋 Show your hand';
            }
            
        } catch (error) {
            console.error('Detection error:', error);
        }
    }

    processHandGestures(landmarks) {
        const indexTip = landmarks[8];
        const thumbTip = landmarks[4];
        
        // Convert to screen coordinates
        const indexPos = {
            x: (1 - indexTip.x) * this.canvas.width,
            y: indexTip.y * this.canvas.height
        };
        
        const thumbPos = {
            x: (1 - thumbTip.x) * this.canvas.width,
            y: thumbTip.y * this.canvas.height
        };
        
        // Calculate pinch distance
        const pinchDistance = Math.sqrt(
            Math.pow(indexPos.x - thumbPos.x, 2) + 
            Math.pow(indexPos.y - thumbPos.y, 2)
        ) / this.canvas.width;
        
        // Update cursor position to index finger
        this.cursorPosition = indexPos;
        this.updateCursor();
        
        // Detect gestures
        const wasPinching = this.isPinching;
        this.isPinching = pinchDistance < this.pinchThreshold;
        
        if (this.isPinching && !wasPinching) {
            this.onPinchStart();
        } else if (!this.isPinching && wasPinching) {
            this.onPinchEnd();
        }
        
        if (this.isPinching) {
            this.onPinchMove();
        }
        
        // Update gesture indicator
        if (this.isPinching) {
            this.gestureIndicator.textContent = '🤏 Pinching';
        } else {
            const eyeStatus = this.isFaceModelLoaded ? '👁️' : '';
            this.gestureIndicator.textContent = `👆 ${eyeStatus} Ready`;
        }
    }

    onPinchStart() {
        this.handCursor.classList.add('pinching');
        
        // Check if pinching over an interactive element
        const element = this.getElementAtPosition(this.cursorPosition.x, this.cursorPosition.y);
        if (element) {
            this.selectedElement = element;
            this.isDragging = true;
            
            // Calculate drag offset
            const rect = element.getBoundingClientRect();
            this.dragOffset = {
                x: this.cursorPosition.x - rect.left,
                y: this.cursorPosition.y - rect.top
            };
            
            // Add selection styling
            element.classList.add('selected');
            
            // Handle app icon clicks
            if (element.classList.contains('app-icon')) {
                this.openApp(element.dataset.app);
            }
            
            // Handle dock icon clicks
            if (element.classList.contains('dock-icon')) {
                this.handleDockAction(element.dataset.app);
            }
        }
    }

    onPinchEnd() {
        this.handCursor.classList.remove('pinching');
        
        if (this.selectedElement) {
            this.selectedElement.classList.remove('selected');
            this.selectedElement = null;
        }
        
        this.isDragging = false;
    }

    onPinchMove() {
        if (this.isDragging && this.selectedElement) {
            // Move floating windows
            if (this.selectedElement.classList.contains('floating-window')) {
                const newX = this.cursorPosition.x - this.dragOffset.x;
                const newY = this.cursorPosition.y - this.dragOffset.y;
                
                // Keep window within screen bounds
                const maxX = window.innerWidth - this.selectedElement.offsetWidth;
                const maxY = window.innerHeight - this.selectedElement.offsetHeight;
                
                this.selectedElement.style.left = Math.max(0, Math.min(newX, maxX)) + 'px';
                this.selectedElement.style.top = Math.max(0, Math.min(newY, maxY)) + 'px';
            }
        }
    }

    getElementAtPosition(x, y) {
        // Hide cursor temporarily to get element underneath
        this.handCursor.style.display = 'none';
        const element = document.elementFromPoint(x, y);
        this.handCursor.style.display = 'block';
        
        // Check if it's an interactive element
        if (element && (
            element.classList.contains('floating-window') ||
            element.classList.contains('app-icon') ||
            element.classList.contains('dock-icon') ||
            element.closest('.floating-window') ||
            element.closest('.app-icon') ||
            element.closest('.dock-icon')
        )) {
            return element.closest('.floating-window') || 
                   element.closest('.app-icon') || 
                   element.closest('.dock-icon') || 
                   element;
        }
        
        return null;
    }

    updateCursor() {
        this.handCursor.style.left = this.cursorPosition.x - 10 + 'px';
        this.handCursor.style.top = this.cursorPosition.y - 10 + 'px';
        this.handCursor.style.display = 'block';
    }

    hideCursor() {
        this.handCursor.style.display = 'none';
    }

    openApp(appName) {
        // Hide all windows first
        this.windows.forEach(window => {
            window.style.display = 'none';
        });
        
        // Show specific app window
        switch(appName) {
            case 'safari':
                document.getElementById('browserWindow').style.display = 'block';
                break;
            case 'settings':
                document.getElementById('settingsWindow').style.display = 'block';
                break;
            case 'music':
                document.getElementById('musicWindow').style.display = 'block';
                break;
            case 'photos':
                this.createPhotosWindow();
                break;
            case 'weather':
                this.createWeatherWindow();
                break;
            case 'messages':
                this.createMessagesWindow();
                break;
            case 'maps':
                this.createMapsWindow();
                break;
            case 'calculator':
                this.createCalculatorWindow();
                break;
            case 'notes':
                this.createNotesWindow();
                break;
            case 'appstore':
                this.createAppStoreWindow();
                break;
            case 'mail':
                this.createMailWindow();
                break;
            case 'calendar':
                this.createCalendarWindow();
                break;
        }
        
        setTimeout(() => {
            if (this.selectedElement) {
                this.selectedElement.classList.remove('selected');
            }
        }, 300);
    }

    createPhotosWindow() {
        const window = document.createElement('div');
        window.className = 'floating-window';
        window.style.cssText = 'top: 20%; left: 25%; width: 500px; height: 400px; z-index: 200;';
        window.innerHTML = `
            <h3 style="margin-top: 0;">📷 Photos</h3>
            <div style="background: rgba(255,255,255,0.05); border-radius: 12px; padding: 20px; height: 320px;">
                <div style="display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; height: 100%;">
                    <div style="background: linear-gradient(135deg, #667eea, #764ba2); border-radius: 12px; display: flex; align-items: center; justify-content: center; font-size: 32px; cursor: pointer;" onclick="this.style.transform='scale(1.05)'">🌅</div>
                    <div style="background: linear-gradient(135deg, #f093fb, #f5576c); border-radius: 12px; display: flex; align-items: center; justify-content: center; font-size: 32px; cursor: pointer;" onclick="this.style.transform='scale(1.05)'">🏔️</div>
                    <div style="background: linear-gradient(135deg, #4facfe, #00f2fe); border-radius: 12px; display: flex; align-items: center; justify-content: center; font-size: 32px; cursor: pointer;" onclick="this.style.transform='scale(1.05)'">🌊</div>
                    <div style="background: linear-gradient(135deg, #43e97b, #38f9d7); border-radius: 12px; display: flex; align-items: center; justify-content: center; font-size: 32px; cursor: pointer;" onclick="this.style.transform='scale(1.05)'">🌸</div>
                    <div style="background: linear-gradient(135deg, #fa709a, #fee140); border-radius: 12px; display: flex; align-items: center; justify-content: center; font-size: 32px; cursor: pointer;" onclick="this.style.transform='scale(1.05)'">🦋</div>
                    <div style="background: linear-gradient(135deg, #a8edea, #fed6e3); border-radius: 12px; display: flex; align-items: center; justify-content: center; font-size: 32px; cursor: pointer;" onclick="this.style.transform='scale(1.05)'">🌺</div>
                </div>
            </div>
        `;
        
        document.querySelector('.vision-ui').appendChild(window);
        this.autoRemoveWindow(window, 8000);
    }

    createWeatherWindow() {
        const window = document.createElement('div');
        window.className = 'floating-window';
        window.style.cssText = 'top: 15%; right: 25%; width: 320px; height: 400px; z-index: 200;';
        window.innerHTML = `
            <h3 style="margin-top: 0;">🌤️ Weather</h3>
            <div style="background: rgba(255,255,255,0.05); border-radius: 12px; padding: 24px; height: 320px; text-align: center;">
                <div style="font-size: 80px; margin-bottom: 16px;">☀️</div>
                <h2 style="margin: 0 0 8px 0; font-size: 48px; font-weight: 300;">${Math.floor(Math.random() * 20) + 65}°</h2>
                <p style="margin: 0 0 24px 0; font-size: 18px; opacity: 0.8;">Sunny</p>
                <div style="background: rgba(255,255,255,0.1); border-radius: 12px; padding: 16px; margin-bottom: 16px;">
                    <div style="display: flex; justify-content: space-between; margin-bottom: 8px;">
                        <span>Feels like</span>
                        <span>${Math.floor(Math.random() * 15) + 70}°</span>
                    </div>
                    <div style="display: flex; justify-content: space-between; margin-bottom: 8px;">
                        <span>Humidity</span>
                        <span>${Math.floor(Math.random() * 30) + 40}%</span>
                    </div>
                    <div style="display: flex; justify-content: space-between;">
                        <span>Wind</span>
                        <span>${Math.floor(Math.random() * 10) + 5} mph</span>
                    </div>
                </div>
                <p style="margin: 0; opacity: 0.7;">Cupertino, CA</p>
            </div>
        `;
        
        document.querySelector('.vision-ui').appendChild(window);
        this.autoRemoveWindow(window, 8000);
    }

    createMessagesWindow() {
        const window = document.createElement('div');
        window.className = 'floating-window';
        window.style.cssText = 'top: 30%; left: 15%; width: 450px; height: 500px; z-index: 200;';
        window.innerHTML = `
            <h3 style="margin-top: 0;">💬 Messages</h3>
            <div style="background: rgba(255,255,255,0.05); border-radius: 12px; padding: 20px; height: 420px; display: flex; flex-direction: column;">
                <div style="flex: 1; overflow-y: auto; margin-bottom: 16px;">
                    <div style="background: rgba(0,122,255,0.8); padding: 12px 16px; border-radius: 18px; margin-bottom: 12px; max-width: 70%; margin-left: auto;">
                        Hey! How's the Vision OS experience?
                    </div>
                    <div style="background: rgba(255,255,255,0.1); padding: 12px 16px; border-radius: 18px; margin-bottom: 12px; max-width: 70%;">
                        Amazing! The hand tracking is so smooth 🤚
                    </div>
                    <div style="background: rgba(0,122,255,0.8); padding: 12px 16px; border-radius: 18px; margin-bottom: 12px; max-width: 70%; margin-left: auto;">
                        I know right! Pinch to interact feels natural
                    </div>
                    <div style="background: rgba(255,255,255,0.1); padding: 12px 16px; border-radius: 18px; margin-bottom: 12px; max-width: 70%;">
                        The floating windows are perfect ✨
                    </div>
                </div>
                <div style="background: rgba(255,255,255,0.1); border-radius: 12px; padding: 12px; display: flex; align-items: center; gap: 12px;">
                    <input style="flex: 1; background: transparent; border: none; color: white; outline: none;" placeholder="Type a message..." readonly>
                    <div style="background: rgba(0,122,255,0.8); border-radius: 50%; width: 32px; height: 32px; display: flex; align-items: center; justify-content: center;">📤</div>
                </div>
            </div>
        `;
        
        document.querySelector('.vision-ui').appendChild(window);
        this.autoRemoveWindow(window, 10000);
    }

    createMapsWindow() {
        const window = document.createElement('div');
        window.className = 'floating-window';
        window.style.cssText = 'top: 20%; right: 10%; width: 500px; height: 400px; z-index: 200;';
        window.innerHTML = `
            <h3 style="margin-top: 0;">🗺️ Maps</h3>
            <div style="background: rgba(255,255,255,0.05); border-radius: 12px; padding: 20px; height: 320px; position: relative; overflow: hidden;">
                <div style="background: linear-gradient(135deg, #667eea, #764ba2); width: 100%; height: 100%; border-radius: 8px; display: flex; align-items: center; justify-content: center; font-size: 64px; position: relative;">
                    🌍
                    <div style="position: absolute; top: 20px; left: 20px; background: rgba(0,0,0,0.5); padding: 12px 16px; border-radius: 8px; font-size: 14px;">
                        📍 Apple Park, Cupertino
                    </div>
                    <div style="position: absolute; bottom: 20px; right: 20px; display: flex; gap: 8px;">
                        <div style="background: rgba(255,255,255,0.2); padding: 8px; border-radius: 8px; font-size: 16px;">🧭</div>
                        <div style="background: rgba(255,255,255,0.2); padding: 8px; border-radius: 8px; font-size: 16px;">📍</div>
                        <div style="background: rgba(255,255,255,0.2); padding: 8px; border-radius: 8px; font-size: 16px;">🔍</div>
                    </div>
                </div>
            </div>
        `;
        
        document.querySelector('.vision-ui').appendChild(window);
        this.autoRemoveWindow(window, 8000);
    }

    createCalculatorWindow() {
        const window = document.createElement('div');
        window.className = 'floating-window';
        window.style.cssText = 'top: 25%; left: 30%; width: 300px; height: 400px; z-index: 200;';
        window.innerHTML = `
            <h3 style="margin-top: 0;">🧮 Calculator</h3>
            <div style="background: rgba(255,255,255,0.05); border-radius: 12px; padding: 20px; height: 320px;">
                <div style="background: rgba(0,0,0,0.3); border-radius: 8px; padding: 20px; margin-bottom: 16px; text-align: right; font-size: 32px; font-weight: 300;">
                    0
                </div>
                <div style="display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px;">
                    <button style="background: rgba(255,255,255,0.1); border: none; border-radius: 8px; padding: 16px; color: white; font-size: 18px; cursor: pointer;" onclick="this.style.transform='scale(0.95)'">C</button>
                    <button style="background: rgba(255,255,255,0.1); border: none; border-radius: 8px; padding: 16px; color: white; font-size: 18px; cursor: pointer;" onclick="this.style.transform='scale(0.95)'">±</button>
                    <button style="background: rgba(255,255,255,0.1); border: none; border-radius: 8px; padding: 16px; color: white; font-size: 18px; cursor: pointer;" onclick="this.style.transform='scale(0.95)'">%</button>
                    <button style="background: rgba(255,159,10,0.8); border: none; border-radius: 8px; padding: 16px; color: white; font-size: 18px; cursor: pointer;" onclick="this.style.transform='scale(0.95)'">÷</button>
                    <button style="background: rgba(255,255,255,0.1); border: none; border-radius: 8px; padding: 16px; color: white; font-size: 18px; cursor: pointer;" onclick="this.style.transform='scale(0.95)'">7</button>
                    <button style="background: rgba(255,255,255,0.1); border: none; border-radius: 8px; padding: 16px; color: white; font-size: 18px; cursor: pointer;" onclick="this.style.transform='scale(0.95)'">8</button>
                    <button style="background: rgba(255,255,255,0.1); border: none; border-radius: 8px; padding: 16px; color: white; font-size: 18px; cursor: pointer;" onclick="this.style.transform='scale(0.95)'">9</button>
                    <button style="background: rgba(255,159,10,0.8); border: none; border-radius: 8px; padding: 16px; color: white; font-size: 18px; cursor: pointer;" onclick="this.style.transform='scale(0.95)'">×</button>
                </div>
            </div>
        `;
        
        document.querySelector('.vision-ui').appendChild(window);
        this.autoRemoveWindow(window, 8000);
    }

    createNotesWindow() {
        const window = document.createElement('div');
        window.className = 'floating-window';
        window.style.cssText = 'top: 20%; right: 15%; width: 450px; height: 500px; z-index: 200;';
        window.innerHTML = `
            <h3 style="margin-top: 0;">📝 Notes</h3>
            <div style="background: rgba(255,255,255,0.05); border-radius: 12px; padding: 20px; height: 420px; display: flex; flex-direction: column;">
                <div style="background: rgba(255,255,255,0.1); border-radius: 8px; padding: 16px; margin-bottom: 16px; border: none; color: white; font-family: inherit; font-size: 16px; font-weight: 600;">Vision OS Experience Notes</div>
                <div style="flex: 1; background: rgba(255,255,255,0.05); border-radius: 8px; padding: 16px; color: white; font-family: inherit; resize: none; border: none; outline: none;">
Today I tested the new Vision OS interface:

• Hand tracking works incredibly smoothly
• Eye tracking adds precision to navigation
• Spatial windows feel natural and intuitive
• The glass morphism effects are stunning
• Pinch gestures respond perfectly

This is the future of computing - seamless interaction between digital and physical worlds.

The floating interface elements create an immersive workspace that adapts to natural human movement.
                </div>
            </div>
        `;
        
        document.querySelector('.vision-ui').appendChild(window);
        this.autoRemoveWindow(window, 10000);
    }

    createAppStoreWindow() {
        const window = document.createElement('div');
        window.className = 'floating-window';
        window.style.cssText = 'top: 25%; left: 20%; width: 500px; height: 450px; z-index: 200;';
        window.innerHTML = `
            <h3 style="margin-top: 0;">📱 App Store</h3>
            <div style="background: rgba(255,255,255,0.05); border-radius: 12px; padding: 20px; height: 370px; overflow-y: auto;">
                <div style="background: rgba(0,122,255,0.1); border-radius: 12px; padding: 20px; margin-bottom: 16px;">
                    <h4 style="margin: 0 0 8px 0; color: #007AFF;">Featured Spatial Apps</h4>
                    <p style="margin: 0; opacity: 0.8; font-size: 14px;">Immersive experiences for Vision OS</p>
                </div>
                <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 16px;">
                    <div style="background: rgba(255,255,255,0.05); border-radius: 12px; padding: 16px; text-align: center;">
                        <div style="font-size: 32px; margin-bottom: 8px;">🎨</div>
                        <h5 style="margin: 0 0 4px 0;">Spatial Paint</h5>
                        <p style="margin: 0; font-size: 12px; opacity: 0.7;">3D Art Creation</p>
                    </div>
                    <div style="background: rgba(255,255,255,0.05); border-radius: 12px; padding: 16px; text-align: center;">
                        <div style="font-size: 32px; margin-bottom: 8px;">🎬</div>
                        <h5 style="margin: 0 0 4px 0;">Cinema</h5>
                        <p style="margin: 0; font-size: 12px; opacity: 0.7;">Immersive Theater</p>
                    </div>
                    <div style="background: rgba(255,255,255,0.05); border-radius: 12px; padding: 16px; text-align: center;">
                        <div style="font-size: 32px; margin-bottom: 8px;">🏗️</div>
                        <h5 style="margin: 0 0 4px 0;">Architect</h5>
                        <p style="margin: 0; font-size: 12px; opacity: 0.7;">3D Design Tool</p>
                    </div>
                    <div style="background: rgba(255,255,255,0.05); border-radius: 12px; padding: 16px; text-align: center;">
                        <div style="font-size: 32px; margin-bottom: 8px;">🧘</div>
                        <h5 style="margin: 0 0 4px 0;">Mindful</h5>
                        <p style="margin: 0; font-size: 12px; opacity: 0.7;">Meditation Space</p>
                    </div>
                </div>
            </div>
        `;
        
        document.querySelector('.vision-ui').appendChild(window);
        this.autoRemoveWindow(window, 8000);
    }

    createMailWindow() {
        const window = document.createElement('div');
        window.className = 'floating-window';
        window.style.cssText = 'top: 30%; right: 20%; width: 480px; height: 400px; z-index: 200;';
        window.innerHTML = `
            <h3 style="margin-top: 0;">✉️ Mail</h3>
            <div style="background: rgba(255,255,255,0.05); border-radius: 12px; padding: 20px; height: 320px;">
                <div style="background: rgba(255,255,255,0.1); border-radius: 8px; padding: 12px; margin-bottom: 16px;">
                    <div style="display: flex; justify-content: space-between; align-items: center;">
                        <span style="font-weight: 600;">📧 Inbox</span>
                        <span style="background: rgba(255,69,58,0.8); padding: 4px 8px; border-radius: 12px; font-size: 12px;">3</span>
                    </div>
                </div>
                <div style="space-y: 12px;">
                    <div style="background: rgba(255,255,255,0.05); border-radius: 8px; padding: 12px; margin-bottom: 8px; border-left: 3px solid #007AFF;">
                        <div style="display: flex; justify-content: space-between; margin-bottom: 4px;">
                            <span style="font-weight: 600; font-size: 14px;">Apple Vision Pro Team</span>
                            <span style="font-size: 12px; opacity: 0.7;">2m ago</span>
                        </div>
                        <p style="margin: 0; font-size: 13px;">Welcome to the future of spatial computing...</p>
                    </div>
                    <div style="background: rgba(255,255,255,0.05); border-radius: 8px; padding: 12px; margin-bottom: 8px;">
                        <div style="display: flex; justify-content: space-between; margin-bottom: 4px;">
                            <span style="font-weight: 600; font-size: 14px;">Developer Updates</span>
                            <span style="font-size: 12px; opacity: 0.7;">1h ago</span>
                        </div>
                        <p style="margin: 0; font-size: 13px;">New SDK features for immersive apps...</p>
                    </div>
                    <div style="background: rgba(255,255,255,0.05); border-radius: 8px; padding: 12px;">
                        <div style="display: flex; justify-content: space-between; margin-bottom: 4px;">
                            <span style="font-weight: 600; font-size: 14px;">WWDC Updates</span>
                            <span style="font-size: 12px; opacity: 0.7;">3h ago</span>
                        </div>
                        <p style="margin: 0; font-size: 13px;">Session recordings now available...</p>
                    </div>
                </div>
            </div>
        `;
        
        document.querySelector('.vision-ui').appendChild(window);
        this.autoRemoveWindow(window, 8000);
    }

    createCalendarWindow() {
        const window = document.createElement('div');
        window.className = 'floating-window';
        window.style.cssText = 'top: 25%; left: 25%; width: 400px; height: 380px; z-index: 200;';
        window.innerHTML = `
            <h3 style="margin-top: 0;">📅 Calendar</h3>
            <div style="background: rgba(255,255,255,0.05); border-radius: 12px; padding: 20px; height: 300px;">
                <div style="text-align: center; margin-bottom: 20px;">
                    <h4 style="margin: 0; font-size: 18px;">August 2025</h4>
                    <p style="margin: 4px 0 0 0; opacity: 0.7;">Saturday, August 10</p>
                </div>
                <div style="display: grid; grid-template-columns: repeat(7, 1fr); gap: 8px; margin-bottom: 20px;">
                    <div style="text-align: center; padding: 8px; font-size: 12px; opacity: 0.7;">S</div>
                    <div style="text-align: center; padding: 8px; font-size: 12px; opacity: 0.7;">M</div>
                    <div style="text-align: center; padding: 8px; font-size: 12px; opacity: 0.7;">T</div>
                    <div style="text-align: center; padding: 8px; font-size: 12px; opacity: 0.7;">W</div>
                    <div style="text-align: center; padding: 8px; font-size: 12px; opacity: 0.7;">T</div>
                    <div style="text-align: center; padding: 8px; font-size: 12px; opacity: 0.7;">F</div>
                    <div style="text-align: center; padding: 8px; font-size: 12px; opacity: 0.7;">S</div>
                    ${Array.from({length: 35}, (_, i) => {
                        const day = i - 2;
                        if (day < 1 || day > 31) return '<div></div>';
                        const isToday = day === 10;
                        const style = isToday ? 'background: rgba(0,122,255,0.8); border-radius: 8px;' : '';
                        return `<div style="text-align: center; padding: 8px; font-size: 14px; ${style}">${day}</div>`;
                    }).join('')}
                </div>
                <div style="background: rgba(0,122,255,0.1); border-radius: 8px; padding: 12px;">
                    <div style="font-size: 12px; opacity: 0.8; margin-bottom: 4px;">2:00 PM</div>
                    <div style="font-weight: 600;">Vision OS Demo</div>
                </div>
            </div>
        `;
        
        document.querySelector('.vision-ui').appendChild(window);
        this.autoRemoveWindow(window, 8000);
    }

    autoRemoveWindow(window, delay = 5000) {
        setTimeout(() => {
            if (window.parentNode) {
                window.style.opacity = '0';
                window.style.transform = 'scale(0.8)';
                setTimeout(() => {
                    if (window.parentNode) {
                        window.parentNode.removeChild(window);
                    }
                }, 300);
            }
        }, delay);
    }

    handleDockAction(action) {
        switch(action) {
            case 'home':
                this.windows.forEach(window => {
                    window.style.display = 'none';
                });
                document.getElementById('homeWindow').style.display = 'block';
                break;
            case 'control':
                this.showControlCenter();
                break;
            case 'apps':
                document.getElementById('homeWindow').style.display = 'block';
                break;
        }
    }

    showControlCenter() {
        const controlCenter = document.createElement('div');
        controlCenter.className = 'floating-window';
        controlCenter.style.cssText = 'top: 20%; right: 10%; width: 300px; height: 400px; z-index: 300;';
        controlCenter.innerHTML = `
            <h3 style="margin-top: 0;">🎛️ Control Center</h3>
            <div style="background: rgba(0,0,0,0.2); border-radius: 10px; padding: 20px; height: 320px;">
                <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 15px;">
                    <div style="background: rgba(74, 144, 226, 0.3); border-radius: 10px; padding: 15px; text-align: center;">
                        <div style="font-size: 24px;">📶</div>
                        <div style="font-size: 12px;">WiFi</div>
                    </div>
                    <div style="background: rgba(74, 144, 226, 0.3); border-radius: 10px; padding: 15px; text-align: center;">
                        <div style="font-size: 24px;">🔵</div>
                        <div style="font-size: 12px;">Bluetooth</div>
                    </div>
                    <div style="background: rgba(255, 193, 7, 0.3); border-radius: 10px; padding: 15px; text-align: center;">
                        <div style="font-size: 24px;">☀️</div>
                        <div style="font-size: 12px;">Brightness</div>
                    </div>
                    <div style="background: rgba(108, 117, 125, 0.3); border-radius: 10px; padding: 15px; text-align: center;">
                        <div style="font-size: 24px;">🔊</div>
                        <div style="font-size: 12px;">Volume</div>
                    </div>
                </div>
                <div style="margin-top: 20px; text-align: center; opacity: 0.7;">
                    <p>🎯 Hand tracking active</p>
                    <p>👁️ Immersion: Full</p>
                </div>
            </div>
        `;
        
        document.querySelector('.vision-ui').appendChild(controlCenter);
        
        setTimeout(() => {
            if (controlCenter.parentNode) {
                controlCenter.parentNode.removeChild(controlCenter);
            }
        }, 4000);
    }

    drawHandTracking(landmarks) {
        // Draw minimal hand tracking for feedback
        const indexTip = landmarks[8];
        const thumbTip = landmarks[4];
        
        const indexPos = {
            x: (1 - indexTip.x) * this.canvas.width,
            y: indexTip.y * this.canvas.height
        };
        
        const thumbPos = {
            x: (1 - thumbTip.x) * this.canvas.width,
            y: thumbTip.y * this.canvas.height
        };
        
        // Draw connection line when pinching
        if (this.isPinching) {
            this.ctx.strokeStyle = '#ff4444';
            this.ctx.lineWidth = 3;
            this.ctx.beginPath();
            this.ctx.moveTo(indexPos.x, indexPos.y);
            this.ctx.lineTo(thumbPos.x, thumbPos.y);
            this.ctx.stroke();
        }
        
        // Draw finger points
        this.ctx.fillStyle = this.isPinching ? '#ff4444' : 'rgba(255, 255, 255, 0.8)';
        this.ctx.beginPath();
        this.ctx.arc(indexPos.x, indexPos.y, 8, 0, 2 * Math.PI);
        this.ctx.fill();
        
        this.ctx.fillStyle = this.isPinching ? '#ff4444' : 'rgba(255, 255, 255, 0.8)';
        this.ctx.beginPath();
        this.ctx.arc(thumbPos.x, thumbPos.y, 6, 0, 2 * Math.PI);
        this.ctx.fill();
    }

    setupEventListeners() {
        // Keyboard shortcuts for demo
        document.addEventListener('keydown', (e) => {
            switch(e.key) {
                case 'h':
                    document.getElementById('homeWindow').style.display = 'block';
                    break;
                case 'c':
                    this.showControlCenter();
                    break;
                case 'Escape':
                    this.windows.forEach(w => w.style.display = 'none');
                    document.getElementById('homeWindow').style.display = 'block';
                    break;
            }
        });
    }
    
    initializeSettings() {
        // Add click handlers for settings toggles
        const toggles = document.querySelectorAll('.setting-toggle');
        toggles.forEach(toggle => {
            toggle.addEventListener('click', () => {
                const circle = toggle.querySelector('.toggle-circle');
                const isOn = toggle.style.backgroundColor === 'rgb(52, 199, 89)';
                
                if (isOn) {
                    toggle.style.backgroundColor = 'rgba(255,255,255,0.2)';
                    circle.style.transform = 'translateX(0)';
                } else {
                    toggle.style.backgroundColor = '#34c759';
                    circle.style.transform = 'translateX(24px)';
                }
            });
        });
    }

    initializeMusicControls() {
        const playButton = document.querySelector('.play-button');
        const progressBar = document.querySelector('.progress-bar');
        let isPlaying = false;
        
        if (playButton) {
            playButton.addEventListener('click', () => {
                isPlaying = !isPlaying;
                playButton.innerHTML = isPlaying ? '⏸️' : '▶️';
                
                if (isPlaying) {
                    // Simulate progress
                    const interval = setInterval(() => {
                        if (!isPlaying) {
                            clearInterval(interval);
                            return;
                        }
                        const current = parseFloat(progressBar.style.width) || 0;
                        if (current < 100) {
                            progressBar.style.width = (current + 0.5) + '%';
                        } else {
                            isPlaying = false;
                            playButton.innerHTML = '▶️';
                            progressBar.style.width = '0%';
                            clearInterval(interval);
                        }
                    }, 100);
                }
            });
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
        
        if (this.faceDetector) {
            this.faceDetector.close();
        }
    }
}

// Initialize Vision OS when page loads
document.addEventListener('DOMContentLoaded', () => {
    const visionOS = new VisionOS();
    
    // Cleanup on page unload
    window.addEventListener('beforeunload', () => {
        visionOS.destroy();
    });
});