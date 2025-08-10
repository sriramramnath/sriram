export class HandDetector {
    constructor(video) {
        this.video = video;
        this.detector = null;
    }

    async loadModel() {
        const model = handPoseDetection.SupportedModels.MediaPipeHands;
        const detectorConfig = {
            runtime: 'mediapipe', // or 'tfjs'
            solutionPath: 'https://cdn.jsdelivr.net/npm/@mediapipe/hands',
            modelType: 'full'
        };
        this.detector = await handPoseDetection.createDetector(model, detectorConfig);
    }

    async detectHands() {
        if (!this.detector) {
            console.error("Hand detector not loaded");
            return;
        }
        return await this.detector.estimateHands(this.video, { flipHorizontal: false });
    }
}
