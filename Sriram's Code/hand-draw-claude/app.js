import { HandDetector } from './handDetector.js';
import { GestureController } from './gestures.js';

class HandDrawApp {
    constructor() {
        this.initializeElements();
        this.initializeState();
        this.initializeEventListeners();
        this.initializeCanvas();
        
        // Performance monitoring
        this.frameCount = 0;
        this.lastFpsUpdate = performance.now();
        this.fps = 0;
        
        this.init();
    }

    initializeElements() {
        // Video and canvas elements
        this.video = document.getElementById('video');
        this.drawCanvas = document.getElementById('drawCanvas');
        this.overlayCanvas = document.getElementById('overlayCanvas');
        this.drawCtx = this.drawCanvas.getContext('2d');
        this.overlayCtx = this.overlayCanvas.getContext('2d');
        
        // Camera placeholder
        this.cameraPlaceholder = document.getElementById('cameraPlaceholder');
        
        // UI elements
        this.statusEl = document.getElementById('status');
        this.gestureIndicator = document.getElementById('gestureIndicator');
        this.brushSizeInput = document.getElementById('brushSize');
        this.brushSizeValue = document.getElementById('brushSizeValue');
        this.colorPicker = document.getElementById('colorPicker');
        this.fpsCounter = document.getElementById('fpsCounter');
        
        // Tool buttons
        this.brushBtn = document.getElementById('brushBtn');
        this.eraserBtn = document.getElementById('eraserBtn');
        this.clearBtn = document.getElementById('clearBtn');
        this.undoBtn = document.getElementById('undoBtn');
        this.redoBtn = document.getElementById('redoBtn');
        this.saveBtn = document.getElementById('saveBtn');
        
        // Help elements
        this.helpOverlay = document.getElementById('helpOverlay');
        this.toggleHelpBtn = document.getElementById('toggleHelp');
        this.closeHelpBtn = document.getElementById('closeHelp');
        
        // Color presets
        this.colorPresets = document.querySelectorAll('.color-preset');
    }

    initializeState() {
        // Drawing state
        this.isDrawing = false;
        this.lastDrawPoint = null;
        this.currentPath = [];
        this.brushSize = parseInt(this.brushSizeInput.value);
        this.brushColor = this.colorPicker.value;
        this.isErasing = false;
        this.currentTool = 'brush';
        
        // Drawing history for undo/redo
        this.drawingHistory = [];
        this.historyStep = -1;
        this.maxHistorySteps = 50;
        
        // Hand detection
        this.handDetector = new HandDetector({
            maxHands: 1,
            minDetectionConfidence: 0.7,
            minTrackingConfidence: 0.5
        });
        
        this.gestureController = new GestureController();
        
        // Camera state
        this.isCameraReady = false;
        this.isModelReady = false;
        
        // Drawing smoothing
        this.smoothingFactor = 0.5;
        this.minDistanceThreshold = 2;
    }

    initializeEventListeners() {
        // Tool buttons
        this.brushBtn.addEventListener('click', () => this.setTool('brush'));
        this.eraserBtn.addEventListener('click', () => this.setTool('eraser'));
        this.clearBtn.addEventListener('click', () => this.clearCanvas());
        this.undoBtn.addEventListener('click', () => this.undo());
        this.redoBtn.addEventListener('click', () => this.redo());
        this.saveBtn.addEventListener('click', () => this.saveDrawing());
        
        // Brush controls
        this.brushSizeInput.addEventListener('input', (e) => {
            this.brushSize = parseInt(e.target.value);
            this.brushSizeValue.textContent = this.brushSize;
        });
        
        this.colorPicker.addEventListener('change', (e) => {
            this.brushColor = e.target.value;
            this.updateSelectedColorPreset();
        });
        
        // Color presets
        this.colorPresets.forEach(preset => {
            preset.addEventListener('click', (e) => {
                const color = e.target.dataset.color;
                this.brushColor = color;
                this.colorPicker.value = color;
                this.updateSelectedColorPreset(preset);
            });
        });
        
        // Help system
        this.toggleHelpBtn.addEventListener('click', () => this.showHelp());
        this.closeHelpBtn.addEventListener('click', () => this.hideHelp());
        
        // Keyboard shortcuts
        document.addEventListener('keydown', (e) => this.handleKeyboard(e));
        
        // Window resize
        window.addEventListener('resize', () => this.resizeCanvas());
    }

    initializeCanvas() {
        this.resizeCanvas();
        
        // Set canvas rendering context options
        this.drawCtx.lineCap = 'round';
        this.drawCtx.lineJoin = 'round';
        this.drawCtx.imageSmoothingEnabled = true;
        this.drawCtx.imageSmoothingQuality = 'high';
        
        this.overlayCtx.lineCap = 'round';
        this.overlayCtx.lineJoin = 'round';
    }

    async init() {
        try {
            // Check browser compatibility
            this.checkBrowserCompatibility();
            
            this.updateStatus('Requesting camera permission...');
            await this.setupCamera();
            this.isCameraReady = true;
            console.log('Camera setup completed successfully');
            
            this.updateStatus('Loading hand detection model...');
            await this.handDetector.loadModel();
            this.isModelReady = true;
            console.log('Hand detection model loaded successfully');
            
            this.updateStatus('Ready to draw!');
            this.updateGestureIndicator('✋ Ready');
            
            // Start the main loop
            this.startMainLoop();
            
            // Save initial state for undo/redo
            this.saveDrawingState();
            
        } catch (error) {
            console.error('Initialization error:', error);
            this.updateStatus(`Error: ${error.message}`);
            
            // Show helpful error message in the UI
            this.showErrorMessage(error.message);
        }
    }

    checkBrowserCompatibility() {
        const issues = [];
        
        if (!navigator.mediaDevices) {
            issues.push('Camera access not supported');
        }
        
        if (!window.MediaSource) {
            issues.push('MediaSource API not supported');
        }
        
        if (!('serviceWorker' in navigator)) {
            console.warn('Service Worker not supported - some features may be limited');
        }
        
        // Check if running on HTTPS or localhost
        if (location.protocol !== 'https:' && location.hostname !== 'localhost' && location.hostname !== '127.0.0.1') {
            issues.push('Camera requires HTTPS or localhost. Try accessing via https:// or localhost');
        }
        
        if (issues.length > 0) {
            throw new Error(`Browser compatibility issues: ${issues.join(', ')}`);
        }
    }

    showErrorMessage(message) {
        // Create error overlay
        const errorOverlay = document.createElement('div');
        errorOverlay.className = 'error-overlay';
        errorOverlay.innerHTML = `
            <div class="error-content">
                <h3>⚠️ Error</h3>
                <p>${message}</p>
                <div class="error-suggestions">
                    <h4>Try these solutions:</h4>
                    <ul>
                        <li>Allow camera permissions when prompted</li>
                        <li>Check if another app is using your camera</li>
                        <li>Refresh the page and try again</li>
                        <li>Use Chrome, Firefox, or Safari for best compatibility</li>
                        <li>Access via https:// or localhost</li>
                    </ul>
                </div>
                <button onclick="location.reload()" class="retry-btn">🔄 Retry</button>
            </div>
        `;
        document.body.appendChild(errorOverlay);
    }

    async setupCamera() {
        try {
            // Check if getUserMedia is supported
            if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
                throw new Error('Camera access not supported in this browser');
            }

            console.log('Requesting camera access...');
            
            // Try different constraint configurations
            const constraints = [
                {
                    video: {
                        facingMode: 'user',
                        width: { ideal: 1280 },
                        height: { ideal: 720 },
                        frameRate: { ideal: 30 }
                    },
                    audio: false
                },
                {
                    video: {
                        facingMode: 'user',
                        width: { ideal: 640 },
                        height: { ideal: 480 }
                    },
                    audio: false
                },
                {
                    video: true,
                    audio: false
                }
            ];

            let stream = null;
            let lastError = null;

            // Try each constraint configuration
            for (const constraint of constraints) {
                try {
                    console.log('Trying camera constraint:', constraint);
                    stream = await navigator.mediaDevices.getUserMedia(constraint);
                    console.log('Camera access granted with constraint:', constraint);
                    break;
                } catch (error) {
                    console.warn('Failed with constraint:', constraint, error);
                    lastError = error;
                    continue;
                }
            }

            if (!stream) {
                throw lastError || new Error('Failed to access camera with any configuration');
            }
            
            this.video.srcObject = stream;
            
            return new Promise((resolve, reject) => {
                this.video.onloadedmetadata = () => {
                    console.log('Video metadata loaded, starting playback...');
                    this.video.play()
                        .then(() => {
                            console.log('Video playback started successfully');
                            // Hide camera placeholder
                            if (this.cameraPlaceholder) {
                                this.cameraPlaceholder.classList.add('hidden');
                            }
                            resolve();
                        })
                        .catch(reject);
                };
                this.video.onerror = (error) => {
                    console.error('Video element error:', error);
                    reject(error);
                };
                
                // Timeout fallback
                setTimeout(() => {
                    if (this.video.readyState === 0) {
                        reject(new Error('Camera initialization timeout'));
                    }
                }, 10000);
            });
        } catch (error) {
            console.error('Camera setup error:', error);
            throw new Error(`Camera setup failed: ${error.message}`);
        }
    }

    startMainLoop() {
        const loop = async () => {
            try {
                await this.processFrame();
                this.updateFPS();
            } catch (error) {
                console.error('Frame processing error:', error);
            }
            requestAnimationFrame(loop);
        };
        
        requestAnimationFrame(loop);
    }

    async processFrame() {
        if (!this.isCameraReady || !this.isModelReady || 
            !this.video.videoWidth || !this.video.videoHeight) {
            return;
        }

        // Clear overlay canvas
        this.overlayCtx.clearRect(0, 0, this.overlayCanvas.width, this.overlayCanvas.height);
        
        // Detect hands
        const hands = await this.handDetector.detectHands(this.video);
        
        if (hands.length > 0) {
            const hand = hands[0];
            this.processHand(hand);
            this.drawHandOverlay(hand);
        } else {
            // No hand detected - stop drawing
            this.stopDrawing();
            this.updateGestureIndicator('🔍 Looking for hand...');
        }
    }

    processHand(hand) {
        // Update gesture recognition
        const gestureEvents = this.gestureController.update(hand);
        const currentGesture = this.gestureController.getCurrentGesture();
        const confidence = this.gestureController.getGestureConfidence();
        
        // Update gesture indicator
        this.updateGestureIndicator(this.getGestureEmoji(currentGesture), confidence);
        
        // Handle gesture events
        this.handleGestureEvents(gestureEvents);
        
        // Handle drawing based on current gesture
        this.handleDrawing(hand, currentGesture, confidence);
    }

    handleGestureEvents(events) {
        if (events.justThreePinch) {
            this.toggleEraser();
        }
        
        if (events.justDoublePalm) {
            this.clearCanvas();
        }
        
        if (events.justOkGesture) {
            this.undo();
        }
    }

    handleDrawing(hand, gesture, confidence) {
        const indexTip = this.handDetector.getLandmark(hand, 'index_finger_tip');
        
        if (!indexTip) return;
        
        // Convert to canvas coordinates
        const canvasPoint = this.handDetector.normalizeToCanvas(
            indexTip, 
            this.drawCanvas.width, 
            this.drawCanvas.height
        );
        
        // Mirror horizontally to match video
        canvasPoint.x = this.drawCanvas.width - canvasPoint.x;
        
        // Determine if we should draw based on gesture and confidence
        const shouldDraw = (gesture === 'pinch' || gesture === 'pointing') && confidence > 0.6;
        
        if (shouldDraw) {
            if (!this.isDrawing) {
                this.startDrawing(canvasPoint);
            } else {
                this.continueDrawing(canvasPoint);
            }
        } else {
            this.stopDrawing();
        }
    }

    startDrawing(point) {
        this.isDrawing = true;
        this.lastDrawPoint = point;
        this.currentPath = [{ ...point }];
        
        // Visual feedback
        document.body.classList.add(this.isErasing ? 'erasing' : 'drawing');
    }

    continueDrawing(point) {
        if (!this.lastDrawPoint) return;
        
        // Check minimum distance to avoid too many points
        const distance = Math.sqrt(
            Math.pow(point.x - this.lastDrawPoint.x, 2) + 
            Math.pow(point.y - this.lastDrawPoint.y, 2)
        );
        
        if (distance < this.minDistanceThreshold) return;
        
        // Smooth the point
        const smoothedPoint = {
            x: this.lastDrawPoint.x * this.smoothingFactor + point.x * (1 - this.smoothingFactor),
            y: this.lastDrawPoint.y * this.smoothingFactor + point.y * (1 - this.smoothingFactor)
        };
        
        this.currentPath.push({ ...smoothedPoint });
        
        // Draw the line segment
        this.drawLine(this.lastDrawPoint, smoothedPoint);
        
        this.lastDrawPoint = smoothedPoint;
    }

    stopDrawing() {
        if (this.isDrawing) {
            this.isDrawing = false;
            this.lastDrawPoint = null;
            
            // Save state for undo/redo if we drew something
            if (this.currentPath.length > 1) {
                this.saveDrawingState();
            }
            
            this.currentPath = [];
            document.body.classList.remove('drawing', 'erasing');
        }
    }

    drawLine(from, to) {
        this.drawCtx.save();
        
        if (this.isErasing) {
            this.drawCtx.globalCompositeOperation = 'destination-out';
            this.drawCtx.strokeStyle = 'rgba(255,255,255,1)';
        } else {
            this.drawCtx.globalCompositeOperation = 'source-over';
            this.drawCtx.strokeStyle = this.brushColor;
        }
        
        this.drawCtx.lineWidth = this.brushSize;
        this.drawCtx.beginPath();
        this.drawCtx.moveTo(from.x, from.y);
        this.drawCtx.lineTo(to.x, to.y);
        this.drawCtx.stroke();
        
        this.drawCtx.restore();
    }

    drawHandOverlay(hand) {
        const ctx = this.overlayCtx;
        
        // Draw hand skeleton
        ctx.strokeStyle = 'rgba(78, 205, 196, 0.8)';
        ctx.lineWidth = 2;
        
        // Draw connections
        for (const [start, end] of HandDetector.HAND_CONNECTIONS) {
            const startPoint = hand.keypoints[start];
            const endPoint = hand.keypoints[end];
            
            const startCanvas = this.handDetector.normalizeToCanvas(
                startPoint, this.overlayCanvas.width, this.overlayCanvas.height
            );
            const endCanvas = this.handDetector.normalizeToCanvas(
                endPoint, this.overlayCanvas.width, this.overlayCanvas.height
            );
            
            // Mirror horizontally
            startCanvas.x = this.overlayCanvas.width - startCanvas.x;
            endCanvas.x = this.overlayCanvas.width - endCanvas.x;
            
            ctx.beginPath();
            ctx.moveTo(startCanvas.x, startCanvas.y);
            ctx.lineTo(endCanvas.x, endCanvas.y);
            ctx.stroke();
        }
        
        // Draw keypoints
        hand.keypoints.forEach((keypoint, index) => {
            const canvasPoint = this.handDetector.normalizeToCanvas(
                keypoint, this.overlayCanvas.width, this.overlayCanvas.height
            );
            canvasPoint.x = this.overlayCanvas.width - canvasPoint.x;
            
            // Different colors for different finger parts
            if (keypoint.name.includes('tip')) {
                ctx.fillStyle = '#ff6b6b';
            } else if (keypoint.name === 'wrist') {
                ctx.fillStyle = '#4ecdc4';
            } else {
                ctx.fillStyle = 'rgba(255, 255, 255, 0.8)';
            }
            
            ctx.beginPath();
            ctx.arc(canvasPoint.x, canvasPoint.y, 4, 0, Math.PI * 2);
            ctx.fill();
        });
    }

    // Tool management
    setTool(toolName) {
        this.currentTool = toolName;
        this.isErasing = (toolName === 'eraser');
        
        // Update UI
        document.querySelectorAll('.tool-btn').forEach(btn => btn.classList.remove('active'));
        
        if (toolName === 'brush') {
            this.brushBtn.classList.add('active');
        } else if (toolName === 'eraser') {
            this.eraserBtn.classList.add('active');
        }
    }

    toggleEraser() {
        this.setTool(this.isErasing ? 'brush' : 'eraser');
    }

    clearCanvas() {
        this.drawCtx.clearRect(0, 0, this.drawCanvas.width, this.drawCanvas.height);
        this.saveDrawingState();
    }

    // Undo/Redo functionality
    saveDrawingState() {
        this.historyStep++;
        
        if (this.historyStep < this.drawingHistory.length) {
            this.drawingHistory.length = this.historyStep;
        }
        
        const imageData = this.drawCtx.getImageData(0, 0, this.drawCanvas.width, this.drawCanvas.height);
        this.drawingHistory.push(imageData);
        
        // Limit history size
        if (this.drawingHistory.length > this.maxHistorySteps) {
            this.drawingHistory.shift();
            this.historyStep--;
        }
    }

    undo() {
        if (this.historyStep > 0) {
            this.historyStep--;
            this.restoreDrawingState();
        }
    }

    redo() {
        if (this.historyStep < this.drawingHistory.length - 1) {
            this.historyStep++;
            this.restoreDrawingState();
        }
    }

    restoreDrawingState() {
        if (this.historyStep >= 0 && this.historyStep < this.drawingHistory.length) {
            const imageData = this.drawingHistory[this.historyStep];
            this.drawCtx.clearRect(0, 0, this.drawCanvas.width, this.drawCanvas.height);
            this.drawCtx.putImageData(imageData, 0, 0);
        }
    }

    saveDrawing() {
        const link = document.createElement('a');
        link.download = `hand-draw-${new Date().toISOString().slice(0, 19).replace(/:/g, '-')}.png`;
        link.href = this.drawCanvas.toDataURL();
        link.click();
    }

    // UI updates
    updateStatus(message) {
        this.statusEl.textContent = message;
    }

    updateGestureIndicator(text, confidence = 1) {
        const confidenceText = confidence < 1 ? ` (${Math.round(confidence * 100)}%)` : '';
        this.gestureIndicator.textContent = text + confidenceText;
    }

    updateSelectedColorPreset(selectedPreset = null) {
        this.colorPresets.forEach(preset => {
            preset.classList.remove('selected');
            if (selectedPreset === preset || 
                (!selectedPreset && preset.dataset.color === this.brushColor)) {
                preset.classList.add('selected');
            }
        });
    }

    getGestureEmoji(gesture) {
        const emojis = {
            'pinch': '🤏 Drawing',
            'three_pinch': '🧽 Eraser Mode',
            'open_palm': '✋ Open Palm',
            'ok': '👌 OK Gesture',
            'fist': '✊ Fist',
            'pointing': '👆 Pointing',
            'relaxed': '🖐️ Relaxed',
            'none': '❓ Unknown'
        };
        return emojis[gesture] || '❓ Unknown';
    }

    // Help system
    showHelp() {
        this.helpOverlay.classList.add('show');
    }

    hideHelp() {
        this.helpOverlay.classList.remove('show');
    }

    // Keyboard shortcuts
    handleKeyboard(e) {
        if (e.target.tagName === 'INPUT') return;
        
        switch (e.key.toLowerCase()) {
            case 'h':
                e.preventDefault();
                this.showHelp();
                break;
            case 'escape':
                e.preventDefault();
                this.hideHelp();
                break;
            case 'c':
                if (e.ctrlKey || e.metaKey) {
                    e.preventDefault();
                    this.clearCanvas();
                }
                break;
            case 'z':
                if (e.ctrlKey || e.metaKey) {
                    e.preventDefault();
                    if (e.shiftKey) {
                        this.redo();
                    } else {
                        this.undo();
                    }
                }
                break;
            case 'e':
                e.preventDefault();
                this.toggleEraser();
                break;
            case 's':
                if (e.ctrlKey || e.metaKey) {
                    e.preventDefault();
                    this.saveDrawing();
                }
                break;
        }
    }

    // Canvas management
    resizeCanvas() {
        const container = document.querySelector('.canvas-container');
        const rect = container.getBoundingClientRect();
        
        const width = rect.width;
        const height = rect.height;
        
        // Store current canvas content
        const imageData = this.drawCtx ? 
            this.drawCtx.getImageData(0, 0, this.drawCanvas.width, this.drawCanvas.height) : null;
        
        // Resize canvases
        [this.drawCanvas, this.overlayCanvas].forEach(canvas => {
            canvas.width = width;
            canvas.height = height;
        });
        
        // Restore canvas content if it existed
        if (imageData) {
            this.drawCtx.putImageData(imageData, 0, 0);
        }
        
        // Reapply canvas settings
        this.initializeCanvas();
    }

    // Performance monitoring
    updateFPS() {
        this.frameCount++;
        const now = performance.now();
        
        if (now - this.lastFpsUpdate >= 1000) {
            this.fps = Math.round((this.frameCount * 1000) / (now - this.lastFpsUpdate));
            this.fpsCounter.textContent = this.fps;
            this.frameCount = 0;
            this.lastFpsUpdate = now;
        }
    }
}

// Initialize the app when DOM is loaded
document.addEventListener('DOMContentLoaded', () => {
    new HandDrawApp();
});
