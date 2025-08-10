# MediaPipe 3D Face Mesh + PixiJS Morphing

This project combines MediaPipe's advanced 3D face mesh tracking with PixiJS's powerful 2D rendering capabilities to create real-time face morphing and image overlay effects.

## Features

- **3D Face Tracking**: Uses MediaPipe's Face Mesh model to track 468 facial landmarks in real-time
- **Advanced Morphing**: PixiJS-powered triangular mesh morphing for smooth image deformation
- **Real-time Performance**: Optimized for 30+ FPS real-time processing
- **Interactive Controls**: Live adjustment of morphing parameters
- **Custom Overlays**: Support for uploading custom images to morph onto faces
- **Debug Visualization**: Optional wireframe and landmark visualization

## Technical Details

### MediaPipe Integration
- Uses MediaPipe Face Mesh for robust 3D facial landmark detection
- Tracks 468 3D points with sub-pixel accuracy
- Includes smoothing algorithms to reduce jitter

### PixiJS Morphing
- Delaunay triangulation of facial landmarks
- Triangle-by-triangle texture mapping
- Hardware-accelerated WebGL rendering
- Efficient mesh geometry updates

### Key Components

1. **Face Detection**: MediaPipe Face Mesh detects facial landmarks
2. **Triangulation**: Delaunay triangulation creates mesh topology
3. **Morphing**: PixiJS applies texture mapping to triangulated mesh
4. **Rendering**: Real-time WebGL rendering with alpha blending

## Controls

- **Morph Strength**: Controls the opacity/intensity of the overlay
- **Mesh Density**: Adjusts the triangulation resolution (more triangles = smoother morphing)
- **Smoothing**: Temporal smoothing to reduce landmark jitter
- **Face Mask**: Constrains overlay to detected face area
- **Wireframe**: Shows the triangular mesh structure
- **Landmarks**: Displays detected facial points

## Usage

1. Allow camera access when prompted
2. Position your face in the camera view
3. Upload a custom image or use the default overlay
4. Adjust parameters using the control panel
5. The system will automatically morph the overlay image onto your face

## Browser Requirements

- WebRTC support for camera access
- WebGL support for hardware acceleration
- Modern browser (Chrome/Firefox/Safari/Edge)

## File Structure

- `index.html` - Main HTML page with controls
- `main.js` - Core application logic
- `face.jpg` - Default overlay image

## Performance Notes

- Uses WebGL for hardware acceleration
- Optimized triangulation algorithms
- Efficient texture updates
- Frame rate monitoring and optimization

## Future Enhancements

- Multiple face support
- 3D transformations using depth information
- Advanced blending modes
- Face expression transfer
- Real-time lighting adjustments
