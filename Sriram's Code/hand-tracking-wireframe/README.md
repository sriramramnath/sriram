# MediaPipe Hand Tracking Wireframe

A real-time hand tracking application that uses MediaPipe to detect and visualize hand landmarks with a wireframe overlay.

## Features

- **Real-time Hand Detection**: Uses MediaPipe's advanced hand tracking model
- **Wireframe Visualization**: Shows hand skeleton with landmark connections
- **Multi-hand Support**: Can track up to 2 hands simultaneously
- **Interactive Controls**: Adjust visualization parameters in real-time
- **Customizable Display**: Toggle points, connections, and labels

## Controls

- **Point Size**: Adjust the size of landmark dots (1-15px)
- **Line Width**: Adjust the thickness of connection lines (1-8px)
- **Show Points**: Toggle landmark points visibility
- **Show Connections**: Toggle wireframe connections
- **Show Labels**: Toggle landmark name labels

## Landmark Information

The application tracks 21 landmarks per hand:
- **Wrist** (1 point)
- **Thumb** (4 points: CMC, MCP, IP, Tip)
- **Index Finger** (4 points: MCP, PIP, DIP, Tip)
- **Middle Finger** (4 points: MCP, PIP, DIP, Tip)
- **Ring Finger** (4 points: MCP, PIP, DIP, Tip)
- **Pinky** (4 points: MCP, PIP, DIP, Tip)

## Color Coding

- **Green**: First hand detected
- **Blue**: Second hand detected
- **Red**: Fingertips (special highlighting)
- **Orange**: Wrist landmark

## Usage

1. Open `index.html` in a modern web browser
2. Grant camera permissions when prompted
3. Show your hands to the camera
4. Use the controls to customize the visualization
5. Experiment with different hand poses and gestures

## Technical Details

- Uses MediaPipe Tasks Vision API for hand detection
- WebGL-accelerated when available
- Runs at 30+ FPS on modern devices
- No external dependencies beyond MediaPipe CDN

## Browser Compatibility

- Chrome 88+
- Firefox 85+
- Safari 14+
- Edge 88+

Requires WebRTC support for camera access and WebAssembly support for MediaPipe.
