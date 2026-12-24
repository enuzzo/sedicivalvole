/**
 * Aircraft drawn once per silhouette and colour, then moved as plain images, so a marker needs no CSS mask and no
 * filter. Measured on an M-series Mac this costs the same as five drop-shadow filters; a weaker GPU is unproven.
 */
export const RADAR_SPRITE_SIZE = 48;
const BODY = 42, OVERSAMPLE = 2, RIM = 1.1, LIMIT = 160;
const sprites = new Map();

const loadImage = url => new Promise((resolve,reject) => {
  const image = new Image();
  image.onload = () => resolve(image); image.onerror = () => reject(new Error('Aircraft silhouette unavailable'));
  image.src = url;
});

function canvas() {
  const element = document.createElement('canvas');
  element.width = element.height = RADAR_SPRITE_SIZE * OVERSAMPLE;
  const context = element.getContext('2d');
  context.scale(OVERSAMPLE, OVERSAMPLE);
  return [element, context];
}

/** The silhouette in one flat colour, fitted and centred like `mask-size: contain`. */
function tinted(image, color) {
  const [element, context] = canvas(), ratio = (image.naturalWidth || 1) / (image.naturalHeight || 1);
  const width = BODY * Math.min(1, ratio), height = BODY * Math.min(1, 1 / ratio);
  context.drawImage(image, (RADAR_SPRITE_SIZE - width) / 2, (RADAR_SPRITE_SIZE - height) / 2, width, height);
  context.globalCompositeOperation = 'source-in';
  context.fillStyle = color; context.fillRect(0, 0, RADAR_SPRITE_SIZE, RADAR_SPRITE_SIZE);
  return element;
}

async function draw(url, fill, rim) {
  const image = await loadImage(url), size = RADAR_SPRITE_SIZE;
  const [body, context] = canvas(), edge = tinted(image, rim);
  for (let i = 0; i < 12; i++) context.drawImage(edge, Math.cos(i * Math.PI / 6) * RIM, Math.sin(i * Math.PI / 6) * RIM, size, size);
  context.drawImage(tinted(image, fill), 0, 0, size, size);
  const [cast, shade] = canvas();
  shade.filter = `blur(${1.2 * OVERSAMPLE}px)`; shade.globalAlpha = 0.42;
  shade.drawImage(tinted(image, '#000'), 0, 0, size, size);
  return {body: `url("${body.toDataURL()}")`, shadow: `url("${cast.toDataURL()}")`};
}

/** Resolves to `{body, shadow}` CSS images. A failed silhouette is forgotten, so the next update asks again. */
export function radarSprite(url, fill, rim) {
  const key = `${fill}|${rim}|${url}`;
  let sprite = sprites.get(key);
  if (!sprite) {
    if (sprites.size >= LIMIT) sprites.delete(sprites.keys().next().value);
    sprite = draw(url, fill, rim);
    sprites.set(key, sprite);
    sprite.catch(() => { if (sprites.get(key) === sprite) sprites.delete(key); });
  }
  return sprite;
}

/** The shadow falls the same way on screen whatever the heading, so it is offset before it is turned. */
export function radarSpriteTransforms(heading, bearing, scale, shadow) {
  const turn = `${Number.isFinite(heading) ? `rotate(${(heading - bearing).toFixed(1)}deg) ` : ''}scale(${scale})`;
  return {body: turn, shadow: shadow ? `translate(${(shadow * 0.6).toFixed(1)}px,${shadow.toFixed(1)}px) ${turn}` : null};
}
