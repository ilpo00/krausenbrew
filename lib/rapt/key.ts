const hex = (bytes: Uint8Array) => Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");

export const newKey = () => hex(crypto.getRandomValues(new Uint8Array(24)));

export const hashKey = async (key: string) =>
  hex(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(key))));

export const PAYLOAD_TEMPLATE = '{"device":"@device_name","gravity":@gravity,"temperature":@temperature}';

export const RESULT_TEXT: Record<string, string> = {
  saved: "Saved to your fermenting batch.",
  no_batch: "Not saved: no batch is marked Fermenting.",
  no_value: "Not saved: no usable gravity or temperature. Check the payload.",
  too_soon: "Skipped: less than 10 minutes after the previous reading.",
  full: "Not saved: the reading limit is reached.",
};
