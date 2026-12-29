import { CLOUDTYPE_VOLUMETRIC, CameraFrame, DynamicSkyEffect, PIXELFORMAT_RGBA16F, TONEMAP_NEUTRAL, type AppBase, type Entity, type Vec3 } from 'playcanvas';
import settings from '../data/app_settings.json';
import { ScreenLight, type ScreenLightLevel } from './ScreenLight';

/** Bloom and volumetric clouds, and with `light` also bounced light and reflections. `clouds` is their quality, 0 to 1. */
export function addPostEffects(app: AppBase, camera: Entity, toSun: Vec3, level: { clouds: number; cloud_scale: number; light: ScreenLightLevel | null }, samples = 4): CameraFrame {
  const { bloom, bloom_threshold, sky: s, bounce, grading } = settings.effects, device = app.graphicsDevice, frame = new CameraFrame(app, camera.camera!);
  frame.rendering.renderFormats = [PIXELFORMAT_RGBA16F]; // its alpha tells ScreenLight what mirrors
  frame.rendering.samples = samples;
  frame.rendering.toneMapping = TONEMAP_NEUTRAL;
  frame.bloom.intensity = bloom;
  frame.bloom.threshold = bloom_threshold;
  frame.grading.enabled = true;
  frame.grading.saturation = grading.saturation;
  frame.grading.contrast = grading.contrast;
  const sky = new DynamicSkyEffect(device);
  sky.lighting = false;
  sky.haze = true;
  sky.elevation = Math.asin(toSun.y) * 180 / Math.PI;
  sky.azimuth = Math.atan2(toSun.x, toSun.z) * 180 / Math.PI;
  sky.luminance = s.luminance;
  sky.turbidity = s.turbidity;
  sky.rayleigh = s.rayleigh;
  sky.hazeDensity = s.haze;
  sky.cloudType = CLOUDTYPE_VOLUMETRIC;
  sky.cloudQuality = level.clouds;
  sky.cloudResolution = level.cloud_scale;
  sky.cloudCoverage = s.coverage;
  sky.cloudSoftness = s.softness;
  sky.cloudBrightness = s.brightness;
  sky.cloudSize = s.size_m;
  sky.windSpeed = s.wind_mps;
  frame.addEffect(sky);
  if (level.light) frame.addEffect(new ScreenLight(device, { ...bounce, ...level.light }));
  frame.enabled = true;
  frame.update();
  return frame;
}
