import { modelFileUrl } from './env';
import {
  FINGERPRINT_MODEL_CACHE,
  SEGMENTATION_MODEL_CACHE,
  type CachedModel,
} from './modelCache';

// Renamed with the model: a new file name is what retires the copy browsers cached (modelDownload.ts).
const SEGMENTATION_MODEL_FILE = 'isnet-general-use-fp16.onnx';
const FINGERPRINT_MODEL_FILE = 'dinov2-small-int8.onnx';

/** The model that cuts an object out: where it is served from, and the cache it is kept in. */
export function segmentationModel(): CachedModel {
  return {
    url: modelFileUrl(SEGMENTATION_MODEL_FILE, document.baseURI),
    cache: SEGMENTATION_MODEL_CACHE,
  };
}

/** The model that fingerprints a photo: where it is served from, and the cache it is kept in. */
export function fingerprintModel(): CachedModel {
  return {
    url: modelFileUrl(FINGERPRINT_MODEL_FILE, document.baseURI),
    cache: FINGERPRINT_MODEL_CACHE,
  };
}
