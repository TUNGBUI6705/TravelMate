import { display } from './contracts.mjs';

function privateStorage() {
  const { ADMIN_SUPABASE_URL, ADMIN_SUPABASE_MEDIA_BUCKET:bucket, ADMIN_SUPABASE_MEDIA_KEY:key } = process.env;
  if (!ADMIN_SUPABASE_URL || !bucket || !key || !/^[a-zA-Z0-9_-]+$/.test(bucket)) return null;
  try {
    const origin = new URL(ADMIN_SUPABASE_URL);
    if (origin.protocol !== 'https:' || origin.username || origin.password || origin.pathname !== '/' ||
        origin.search || origin.hash || !origin.hostname.endsWith('.supabase.co')) return null;
    return { origin,bucket,key };
  } catch { return null; }
}

export const hasPrivateMedia = () => Boolean(privateStorage());

async function signedImage(config,path,tripId) {
  if (typeof path !== 'string' || !path.startsWith('gallery/' + tripId + '/') ||
      !/^gallery\/[^/]+\/[a-zA-Z0-9_.-]+$/.test(path) || path.endsWith('/.') || path.endsWith('/..')) return '';
  const endpoint = new URL('/storage/v1/object/sign/' + config.bucket + '/' +
    path.split('/').map(encodeURIComponent).join('/'),config.origin);
  try {
    const result = await fetch(endpoint,{method:'POST',signal:AbortSignal.timeout(4000),redirect:'error',
      headers:{ apikey:config.key,Authorization:'Bearer ' + config.key,'Content-Type':'application/json' },
      body:JSON.stringify({ expiresIn:300 })});
    if (!result.ok) return '';
    const data = await result.json();
    const supplied = data.signedURL || data.signedUrl;
    if (typeof supplied !== 'string' || !supplied.startsWith('/object/sign/')) return '';
    return new URL('/storage/v1' + supplied,config.origin).href;
  } catch { return ''; }
}

export async function tripPhoto(data,id,tripId,config = privateStorage()) {
  const row = display.photos(data,id);
  if (!config || row.status !== 'READY') return row;
  const [image,fullImage] = await Promise.all([
    signedImage(config,data.thumbnailPath,tripId),signedImage(config,data.storagePath,tripId)
  ]);
  return { ...row,image:image || fullImage,fullImage };
}
