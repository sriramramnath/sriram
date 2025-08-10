export class Gestures {
    recognize(keypoints) {
        const thumbTip = keypoints.find(k => k.name === 'thumb_tip');
        const indexTip = keypoints.find(k => k.name === 'index_finger_tip');
        const middleTip = keypoints.find(k => k.name === 'middle_finger_tip');
        const ringTip = keypoints.find(k => k.name === 'ring_finger_tip');
        const pinkyTip = keypoints.find(k => k.name === 'pinky_tip');

        const indexMcp = keypoints.find(k => k.name === 'index_finger_mcp');

        if (!thumbTip || !indexTip || !middleTip || !ringTip || !pinkyTip || !indexMcp) {
            return 'unknown';
        }

        // Simple gesture: index finger up for drawing
        if (indexTip.y < indexMcp.y && 
            middleTip.y > indexMcp.y && 
            ringTip.y > indexMcp.y && 
            pinkyTip.y > indexMcp.y) {
            return 'draw';
        }

        return 'none';
    }
}
