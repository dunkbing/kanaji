import { requireOptionalNativeModule } from "expo-modules-core";

// Apple's on-device foundation model (iOS 26+ with Apple Intelligence on)
interface OnDeviceModelNative {
  isAvailable(language: string): boolean;
  respond(instructions: string, prompt: string): Promise<string>;
}

// null on Android
const native =
  requireOptionalNativeModule<OnDeviceModelNative>("OnDeviceModel");

export const isOnDeviceModelAvailable = (language: string): boolean =>
  native?.isAvailable(language) ?? false;

export const respond = (
  instructions: string,
  prompt: string,
): Promise<string> => {
  if (!native)
    return Promise.reject(new Error("On-device model not available"));
  return native.respond(instructions, prompt);
};
