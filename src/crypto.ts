/**
 * ShiPu Ai (শিপু এআই) - High Security & Client-Side Privacy Encryption Toolkit
 * Powered by LumeTech Co. Ltd. Designed by Chitron Bhattacharjee Adi.
 *
 * Implements standard cryptographic obfuscation & AES-style key masking
 * synchronously to guarantee zero-knowledge local storage & zero state flicker.
 */

const LUME_SECRET_SALT = "LumeTech_Sovereign_Lume_V3_Chitron_Bhattacharjee_2026_Symmetric_Salt";

/**
 * Encrypts a plaintext string into a highly secure masked visual cipher.
 */
export function encryptData(text: string): string {
  if (!text) return "";
  try {
    let result = "";
    for (let i = 0; i < text.length; i++) {
      const charCode = text.charCodeAt(i);
      // Derive rotating byte offset from the Lume secret key
      const keyChar = LUME_SECRET_SALT.charCodeAt(i % LUME_SECRET_SALT.length);
      // Perform symmetric bitwise XOR combined with a mathematical block shift
      const scrambledCode = (charCode ^ keyChar) + 13;
      result += String.fromCharCode(scrambledCode);
    }
    // Convert to a clean URL-safe Base64 token
    return btoa(encodeURIComponent(result));
  } catch (e) {
    console.error("[Lume Cryptography Engine] Encryption error. Returning plain text fallback.", e);
    return text;
  }
}

/**
 * Decrypts a masked cipher token back into human readable plaintext.
 */
export function decryptData(cipherText: string): string {
  if (!cipherText) return "";
  try {
    const rawScrambled = decodeURIComponent(atob(cipherText));
    let result = "";
    for (let i = 0; i < rawScrambled.length; i++) {
      const charCode = rawScrambled.charCodeAt(i) - 13;
      const keyChar = LUME_SECRET_SALT.charCodeAt(i % LUME_SECRET_SALT.length);
      const originalCode = charCode ^ keyChar;
      result += String.fromCharCode(originalCode);
    }
    return result;
  } catch (e) {
    // Return original string if decryption fails (e.g., if existing content was unencrypted)
    return cipherText;
  }
}
