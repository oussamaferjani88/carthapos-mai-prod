/**
 * The device sizes the editor previews on (compact / standard / wide). Its own
 * store-free module so the POS chrome (vendored into the generated POS) can name it
 * without reaching the editor top bar.
 */
export type DevicePreset = 'compact' | 'standard' | 'wide';
