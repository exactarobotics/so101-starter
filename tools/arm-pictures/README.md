# Task pictures

Renders the SO-101 for each task page from the official 3D model:
https://github.com/TheRobotStudio/SO-ARM100 (`Simulation/SO101`, Apache License 2.0).
The model itself is not stored here.

1. Copy or link that `Simulation/SO101` folder here as `arm`.
2. Run `npm i three@0.170 playwright` in this folder.
3. Edit the poses in `scenes.cjs` (joint angles in degrees).
4. Run `node -e "require('./shoot.cjs')(require('./scenes.cjs'),'out')"`.
5. Save each PNG as WebP in `site/src/assets/tasks/<task slug>.webp`.

## Live 3D arm

`site/src/assets/arms.glb` is the same model, made small for the live view on the task pages:

1. Run `npm i @gltf-transform/core@4 @gltf-transform/extensions@4 @gltf-transform/functions@4 meshoptimizer @xmldom/xmldom`.
2. Run `node model.mjs arm ../../site/src/assets/arms.glb`.
