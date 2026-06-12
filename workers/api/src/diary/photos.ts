// Photo sync across R2 buckets
import type { Env } from '../types.js';

export async function mirrorPhoto(env: Env, diaryKey: string): Promise<string> {
  const newKey = `erp-${diaryKey}`;
  const obj = await env.DIARY_R2!.get(diaryKey);
  if (!obj) throw new Error(`Source photo missing: ${diaryKey}`);
  
  await env.ERP_R2!.put(newKey, obj.body, {
    httpMetadata: obj.httpMetadata,
  });
  
  return newKey;
}

export async function deleteMirrorPhotos(env: Env, keysJson: string | null): Promise<void> {
  if (!keysJson) return;
  
  let keys: string[];
  try {
    keys = JSON.parse(keysJson);
  } catch {
    return;
  }
  
  if (!Array.isArray(keys)) return;
  
  await Promise.all(
    keys.map(k => env.ERP_R2!.delete(k).catch(() => {}))
  );
}

export async function mirrorAllPhotos(env: Env, photoKey: string | null, attachmentKeysJson: string | null): Promise<string[]> {
  const mirroredKeys: string[] = [];
  
  // Mirror main photo
  if (photoKey) {
    try {
      const newKey = await mirrorPhoto(env, photoKey);
      mirroredKeys.push(newKey);
    } catch (e) {
      console.warn(`[photos] Failed to mirror ${photoKey}: ${String(e)}`);
    }
  }
  
  // Mirror attachment photos
  if (attachmentKeysJson) {
    let attachmentKeys: string[];
    try {
      attachmentKeys = JSON.parse(attachmentKeysJson);
    } catch {
      return mirroredKeys;
    }
    
    if (Array.isArray(attachmentKeys)) {
      for (const key of attachmentKeys) {
        try {
          const newKey = await mirrorPhoto(env, key);
          mirroredKeys.push(newKey);
        } catch (e) {
          console.warn(`[photos] Failed to mirror ${key}: ${String(e)}`);
        }
      }
    }
  }
  
  return mirroredKeys;
}
