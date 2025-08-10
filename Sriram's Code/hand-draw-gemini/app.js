import { HandDetector } from './handDetector.js';
import { Gestures } from './gestures.js';

class App {
    constructor() {
        this.video = document.getElementById('video');
        this.canvas = document.getElementById('canvas');
        this.ctx = this.canvas.getContext('2d');
        this.colorPicker = document.getElementById('colorPicker');
        this.brushSize = document.getElementById('brushSize');
        this.clearButton = document.getElementById('clearButton');

        this.drawing = false;
        this.lastX = 0;
        this.lastY = 0;

        this.handDetector = new HandDetector(this.video);
        this.gestures = new Gestures();

        this.init();
    }

    async init() {
        await this.setupCamera();
        await this.handDetector.loadModel();
        this.setupEventListeners();
        this.detectHands();
    }

    async setupCamera() {
        const stream = await navigator.mediaDevices.getUserMedia({ video: true });
        this.video.srcObject = stream;
        return new Promise((resolve) => {
            this.video.onloadedmetadata = () => {
                this.canvas.width = this.video.videoWidth;
                this.canvas.height = this.video.videoHeight;
                resolve();
            };
        });
    }

    setupEventListeners() {
        this.clearButton.addEventListener('click', () => {
            this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
        });
    }

    async detectHands() {
        const hands = await this.handDetector.detectHands();

        this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height); // Clear canvas for redrawing

        if (hands && hands.length > 0) {
            this.processHand(hands[0]);
        }

        requestAnimationFrame(() => this.detectHands());
    }

    processHand(hand) {
        const gesture = this.gestures.recognize(hand.keypoints);
        const indexFinger = hand.keypoints.find(k => k.name === 'index_finger_tip');

        this.drawKeypoints(hand.keypoints);

        if (gesture === 'draw' && indexFinger) {
            const x = this.canvas.width - (indexFinger.x / this.video.videoWidth) * this.canvas.width;
            const y = (indexFinger.y / this.video.videoHeight) * this.canvas.height;

            if (!this.drawing) {
                this.drawing = true;
                this.lastX = x;
                this.lastY = y;
            }

            this.drawLine(this.lastX, this.lastY, x, y);
            this.lastX = x;
            this.lastY = y;
        } else {
            this.drawing = false;
        }
    }

    drawKeypoints(keypoints) {
        for (const keypoint of keypoints) {
            const x = this.canvas.width - (keypoint.x / this.video.videoWidth) * this.canvas.width;
            const y = (keypoint.y / this.video.videoHeight) * this.canvas.height;
            this.ctx.fillStyle = 'red';
            this.ctx.beginPath();
            this.ctx.arc(x, y, 3, 0, 2 * Math.PI);
            this.ctx.fill();
        }
    }

    drawLine(x1, y1, x2, y2) {
        this.ctx.beginPath();
        this.ctx.strokeStyle = this.colorPicker.value;
        this.ctx.lineWidth = this.brushSize.value;
        this.ctx.lineCap = 'round';
        this.ctx.moveTo(x1, y1);
        this.ctx.lineTo(x2, y2);
        this.ctx.stroke();
    }

    drawHand(hand) {
        this.ctx.fillStyle = 'red';
        this.ctx.strokeStyle = 'white';
        this.ctx.lineWidth = 2;

        for (const keypoint of hand.keypoints) {
            this.ctx.beginPath();
            this.ctx.arc((this.canvas.width - (keypoint.x / this.video.videoWidth) * this.canvas.width), (keypoint.y / this.video.videoHeight) * this.canvas.height, 5, 0, 2 * Math.PI);
            this.ctx.fill();
        }

        const connections = [
            ['wrist', 'thumb_mcp'], ['thumb_mcp', 'thumb_ip'], ['thumb_ip', 'thumb_tip'],
            ['wrist', 'index_finger_mcp'], ['index_finger_mcp', 'index_finger_pip'], ['index_finger_pip', 'index_finger_dip'], ['index_finger_dip', 'index_finger_tip'],
            ['wrist', 'middle_finger_mcp'], ['middle_finger_mcp', 'middle_finger_pip'], ['middle_finger_pip', 'middle_finger_dip'], ['middle_finger_dip', 'middle_finger_tip'],
            ['wrist', 'ring_finger_mcp'], ['ring_finger_mcp', 'ring_finger_pip'], ['ring_finger_pip', 'ring_finger_dip'], ['ring_finger_dip', 'ring_finger_tip'],
            ['wrist', 'pinky_mcp'], ['pinky_mcp', 'pinky_pip'], ['pinky_pip', 'pinky_dip'], ['pinky_dip', 'pinky_tip']
        ];

        for (const connection of connections) {
            const from = hand.keypoints.find(k => k.name === connection[0]);
            const to = hand.keypoints.find(k => k.name === connection[1]);
            if (from && to) {
                this.ctx.beginPath();
                this.ctx.moveTo((this.canvas.width - (from.x / this.video.videoWidth) * this.canvas.width), (from.y / this.video.videoHeight) * this.canvas.height);
                this.ctx.lineTo((this.canvas.width - (to.x / this.video.videoWidth) * this.canvas.width), (to.y / this.video.videoHeight) * this.canvas.height);
                this.ctx.stroke();
            }
        }
    }
}

new App();
