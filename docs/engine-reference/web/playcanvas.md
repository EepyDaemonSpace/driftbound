# PlayCanvas: notes for this project

Last verified: 2026-12-28 | Pinned: `playcanvas` 2.25.0

**Grades:** **[S]** read in the installed package's `build/playcanvas.d.ts`; **[R]** seen running in this project.
Only what the prototype uses is covered. Look anything else up in that type file first.

- The package ships its own types; there is no `@types` package. **[S]**
- Start-up without the editor: `createGraphicsDevice(canvas, { deviceTypes })`, then `new AppBase(canvas)`,
  `app.init(options)` with an `AppOptions`, then `app.start()`. **[R]**
- `AppOptions.componentSystems` must name every component used (`RenderComponentSystem`, `CameraComponentSystem`,
  `LightComponentSystem`). **[R]**
- `deviceTypes: ['webgpu', 'webgl2']` tries them in order; read `device.deviceType` to see which one started. **[R]**
- `StandardMaterial` renders on both backends with no shader compiler download. **[R]**
- Fog is `app.scene.fog` (`type`, `color`, `start`, `end`), not fields on the scene. **[S]**
- Pixel ratio: set `graphicsDevice.maxPixelRatio`, then `app.resizeCanvas()`. **[R]**
- Custom geometry: `Mesh.setPositions/setNormals/setUvs/setIndices`, then `mesh.update()`. **[R]**
- Debug lines: `app.scene.drawLine(start, end, color, depthTest)`, one frame each. **[R]**
- Axes: Y up, right-handed. This project's cars face -Z with +X to the right.
- `ShaderMaterial` with WGSL: put each `attribute`, `uniform`, `varying` and `var` texture declaration on its own line.
  Several on one line are missed and the release build draws nothing, with no message. **[R]**
- A `VertexBuffer` needs one `unlock()` before its first draw, or WebGPU rejects the whole frame. **[R]**
- `Mesh.setPositions` + `update()` every frame is slow; for moving geometry write into `VertexBuffer.lock()`. **[R]**
- `ConvolverNode` (Web Audio) takes only buffers at the context's own sample rate; other nodes resample. **[R]**
- `CameraFrame` effects: an own effect extends `CameraFrameEffect`; its passes extend `RenderPassShaderQuad`. **[R]**
- With `CameraFrame`, 4 samples plus an effect that needs `FRAMERESOURCE_DEPTH` draws the scene twice (a depth prepass). On the
  Intel chip that costs more than the effect itself; with 1 sample there is no prepass, but thin lines break up. **[R]**
- The final pass copies the scene's alpha to the canvas; if it is not 1 the page shows through. **[R]**
- In a full-screen shader, `uv0.y` runs up in GLSL and down in WGSL. **[S]**
- `app.autoRender` stays true after `app.start()`: a page that draws by hand (tests, `?manual=1`) must set it to false, or every
  frame is drawn twice and timings come out about double. **[R]**
