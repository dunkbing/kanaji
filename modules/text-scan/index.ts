import { requireOptionalNativeModule } from "expo-modules-core";

// On-device Japanese text recognition: Apple Vision (iOS), ML Kit (Android)
interface TextScanNative {
  recognize(uri: string): Promise<string>;
}

// null in builds made before this module existed
const native = requireOptionalNativeModule<TextScanNative>("TextScan");

export const isTextScanAvailable = native !== null;

export const recognizeText = (uri: string): Promise<string> =>
  native
    ? native.recognize(uri)
    : Promise.reject(new Error("Text scan not available"));
