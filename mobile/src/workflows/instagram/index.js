/**
 * Instagram app-specific actions for Glance on Android.
 *
 * Active only while the foreground package is com.instagram.android. All device
 * access goes through an injected adapter (see workflow.js); see README.md.
 */
export { createInstagramWorkflow, INSTAGRAM_MAX_CHOICES, detectScreen } from './workflow.js';
export { DEFAULT_SELECTORS } from './selectors.js';
export { INSTAGRAM_PACKAGE_NAME, isInstagramPackage, inactiveReason } from './snapshot.js';
export {
  createInstagramNativeWorkflow, createInstagramNativeAdapter, INSTAGRAM_PACKAGE, NATIVE_CHOICE_PREFIX, APP_GONE_REASONS,
} from './native.js';
