import { test } from 'node:test';
import assert from 'node:assert/strict';
import { photoMime, MAX_PHOTO_BYTES, MAX_PHOTOS } from '../src/gallery.js';
test('gallery accepts only supported raster image headers and bounds storage',()=>{
 assert.equal(photoMime(Uint8Array.from([255,216,255,0,0,0,0,0,0,0,0,0])), 'image/jpeg');
 assert.equal(photoMime(new TextEncoder().encode('RIFFxxxxWEBP')), 'image/webp');
 assert.equal(photoMime(new TextEncoder().encode('<svg/onload=bad>')), null);
 assert.equal(MAX_PHOTO_BYTES,1500000);
 assert.equal(MAX_PHOTOS,100);
});
