// ===============================================================
// PATCHWORK 9 / COLLAGE
//
// The page starts empty. Everyone pastes pictures from the gallery
// onto one shared page, and moves them around together.
// ===============================================================


// ---------------------------------------------------------------
// 1. SETTINGS (change these numbers to change the collage)
// ---------------------------------------------------------------

// How wide a one-of-a-kind piece is, as a share of the page width.
const ONE_OFF_SIZE = 0.09;

// How far a piece may be turned, in degrees, either way.
// WHY so little: a piece glued by hand is never perfectly straight,
// but a mountain turned 90 degrees stops being a mountain.
const TILT = 8;

// How big the page is, in windows (3 = 3 windows across and 3 down).
const PAGE = 3;


// ---------------------------------------------------------------
// 2. THE THINGS WE REMEMBER
// ---------------------------------------------------------------
let pieces = [];    // every piece on the page: which PNG, where, how big, how tilted, how faint
let held = null;    // the piece the mouse is carrying right now (null = none)

// ---------------------------------------------------------------
// 3. LOADING AND STARTING
// ---------------------------------------------------------------

function setup() {
  createCanvas(windowWidth * PAGE, windowHeight * PAGE);

  // Place pictures by their middle, not their top-left corner.
  // WHY: a piece then turns around its own centre, like paper under a finger.
  imageMode(CENTER);

  // Angles in degrees (8) instead of radians (0.14): easier to read.
  angleMode(DEGREES);

  // A collage is a still picture. p5 normally redraws 60 times a second;
  // noLoop() stops that, and we call redraw() only when something changes.
  // WHY: less work for the computer, and nothing to keep track of over time.
  noLoop();

  connect();
  buildGallery();
  window.scrollTo((width - windowWidth) / 2, (height - windowHeight) / 2);
}


// ---------------------------------------------------------------
// 4. ADDING YOUR OWN PNGs (the button in the corner)
// ---------------------------------------------------------------

// Pastes one PNG once, solid, on top.
// push = put at the END of the list, so it is drawn last, on top of
// the pile, like the final thing you glue down.
// "solo: true" is the label that tells draw() not to multiply it.
function addOneOff(img) {
  pieces.push({
    img: img,
    x: random(0.15, 0.85),
    y: random(0.15, 0.85),
    size: ONE_OFF_SIZE,
    angle: random(-TILT, TILT),
    alpha: 1,                       // always solid
    solo: true,
  });
}


// Called by the button in index.html with the PNGs you picked.
function addPngs(files) {
  for (const file of files) {
    // The browser gives the picked file a temporary web address, so
    // p5 can load it exactly like a file from the cutouts folder.
    // The PNG never leaves your computer.
    loadImage(URL.createObjectURL(file), img => {
      addOneOff(img);
      redraw();
    });
  }
}


// ---------------------------------------------------------------
// 4c. THE GALLERY (every PNG in the cutouts folder)
// ---------------------------------------------------------------

// How wide a gallery piece is when pasted, as a share of the page width.
const GALLERY_SIZE = 0.25;

// Pictures already loaded, by file name, so each PNG is loaded only once
// even if you paste it ten times.
const galleryImgs = {};

function galleryImg(src) {
  src = src.replace(/\.png$/, '.webp');   // collages saved before the switch to WebP
  if (!galleryImgs[src]) galleryImgs[src] = loadImage(src, () => redraw());
  return galleryImgs[src];
}

// Ask the server which PNGs are in the folder and show one thumbnail each.
// loading="lazy": some PNGs are 15 MB, so only the ones you scroll to are fetched.
function buildGallery() {
  const grid = document.querySelector('#gallery .grid');
  fetch('cutouts.json').then(r => r.json()).then(files => {
    for (const file of files) {
      const src = 'cutouts/' + encodeURIComponent(file);
      const thumb = document.createElement('img');
      thumb.src = src;
      thumb.title = file;
      thumb.loading = 'lazy';
      thumb.draggable = true;
      // click: paste in the middle of what you see, a bit scattered so pieces don't pile up exactly
      thumb.onclick = () => pasteFromGallery(src,
        (scrollX + windowWidth / 2) / width + random(-0.1, 0.1),
        (scrollY + windowHeight / 2) / height + random(-0.1, 0.1));
      thumb.ondragstart = e => e.dataTransfer.setData('text/plain', src);
      grid.appendChild(thumb);
    }
  });

  // Dropping a thumbnail on the page pastes it right where you let go.
  const cnv = document.querySelector('canvas');
  cnv.addEventListener('dragover', e => e.preventDefault());
  cnv.addEventListener('drop', e => {
    e.preventDefault();
    const src = e.dataTransfer.getData('text/plain');
    if (src.startsWith('cutouts/')) pasteFromGallery(src, e.offsetX / width, e.offsetY / height);
  });
}

// Paste one gallery PNG at (x, y), shares of the page. Then it is a piece
// like any other: drag it around, or drop it in the bin.
// WHY "src" is kept on the piece: other people's browsers need the file
// name to load the same picture when the piece is shared with them.
function pasteFromGallery(src, x, y) {
  const multiply = document.getElementById('galleryMultiply').checked;
  const p = {
    id: 'g' + Date.now() + Math.floor(Math.random() * 1e6),   // unique across everyone's browsers
    src: src,
    img: galleryImg(src),
    x: x,
    y: y,
    size: GALLERY_SIZE,
    angle: random(-TILT, TILT),
    alpha: 1,
    solo: !multiply,
  };
  // Same rule as the rest: solid pieces on top, multiplied ones underneath.
  if (p.solo) pieces.push(p); else pieces.unshift(p);
  socket.emit('add', pieceData(p));
  redraw();
}

// The part of a piece that can travel to other browsers (not the picture itself).
function pieceData(p) {
  return { id: p.id, src: p.src, x: p.x, y: p.y, size: p.size,
           angle: p.angle, alpha: p.alpha, solo: p.solo };
}

// Rebuild a gallery piece that someone else pasted.
function pieceFromData(d) {
  return Object.assign({ img: galleryImg(d.src) }, d);
}


// ---------------------------------------------------------------
// 5. DRAWING
// ---------------------------------------------------------------
function draw() {
  // Start from a clean white page. The page has to be painted the
  // normal way (BLEND), otherwise white would multiply with the old
  // drawing and nothing would be erased.
  blendMode(BLEND);
  background(255);

  // From here on, everything multiplies with what is under it.
  // Multiply can only darken, like stacking slides or printing ink on ink:
  //   - on the white page a piece keeps its own colours (colour x white = colour)
  //   - where two pieces overlap you see both, darker
  //   - the see-through part of a PNG changes nothing at all
  // WHY this and not plain see-through pieces: with plain opacity the top
  // piece hides the one below and overlaps go grey and milky. Multiply
  // keeps both pictures readable and the colours deep.
  // BONUS: because multiplying works the same in any order, it does not
  // matter which piece is "on top". So we never need to sort the pile.
  // The one exception: a "solo" piece (the cat) is pasted the normal
  // way (BLEND), so it covers what is under it and stays fully visible.
  for (const p of pieces) {
    blendMode(p.solo ? BLEND : MULTIPLY);

    push();                           // remember the page as it is...
    translate(p.x * width, p.y * height);   // ...move to where the piece goes
    rotate(p.angle);                        // ...turn the page a little

    // How faint this piece is. We ask the canvas directly instead of
    // using p5's tint(), because tint() recolours the whole picture
    // every time and is slow with big photos.
    drawingContext.globalAlpha = p.alpha;

    // Draw the piece. Width comes from its size; the height follows
    // from the picture's own shape, so it is never squashed.
    const w = p.size * windowWidth;
    image(p.img, 0, 0, w, w * p.img.height / p.img.width);

    pop();                               // put the page back straight for the next piece
  }
}


// ---------------------------------------------------------------
// 6. MOVING PIECES BY HAND
// ---------------------------------------------------------------

// Pick up the piece whose middle is closest to the mouse.
// (Clicks on the buttons are ignored, so pressing "add PNG" never
// grabs a piece by accident.)
// WHY "closest middle": the pieces are see-through and overlap, so
// "the one under the mouse" would need a lot of code to work out.
// Closest middle is one line and feels right.
function mousePressed(event) {
  if (event.target.tagName !== 'CANVAS' || !pieces.length) return;
  held = pieces[0];
  for (const p of pieces) {
    if (dist(mouseX, mouseY, p.x * width, p.y * height) <
        dist(mouseX, mouseY, held.x * width, held.y * height)) held = p;
  }

  // Remember where on the piece we grabbed it, so it does not jump
  // to the mouse but stays under the finger.
  held.grabX = held.x - mouseX / width;
  held.grabY = held.y - mouseY / height;
}

function mouseDragged() {
  if (!held) return;
  held.x = mouseX / width + held.grabX;
  held.y = mouseY / height + held.grabY;
  socket.emit('move', { id: held.id, x: held.x, y: held.y });
  redraw();
}

function mouseReleased() {
  if (held && dist(winMouseX, winMouseY, windowWidth - 60, windowHeight - 60) < 50) {
    pieces.splice(pieces.indexOf(held), 1); 
    socket.emit('remove', held.id);  // take this piece out of the list
    redraw();
  }
  held = null;
}


// ---------------------------------------------------------------
// 7. KEYS AND WINDOW
// ---------------------------------------------------------------
function keyPressed() {
  if (key === ' ') { pieces = []; sendLayout(); redraw(); }          // space: clear the page
  if (key === 's' || key === 'S') saveCanvas('patchwork9', 'png');   // S: keep this one
}

// If the window changes size, the page follows. The pieces are stored
// as shares of the page, so they land in the right place by themselves.
function windowResized() {
  resizeCanvas(windowWidth * PAGE, windowHeight * PAGE);
  redraw();
}

let socket;

function connect() {
  // One WebSocket to the server. "socket" keeps the same emit/on as
  // socket.io had, so nothing else in this file had to change.
  const ws = new WebSocket(location.origin.replace('http', 'ws') + '/ws');
  const handlers = {};
  socket = {
    emit: (type, data) => ws.readyState === 1 && ws.send(JSON.stringify({ type, data })),
    on: (type, fn) => handlers[type] = fn,
  };
  ws.onmessage = e => { const m = JSON.parse(e.data); handlers[m.type](m.data); };
  ws.onclose = () => setTimeout(() => location.reload(), 2000);   // lost the server: reload to reconnect

  socket.on('layout', data => {
    if (!data) return sendLayout();
    // Only gallery pieces are shared (old starting-collage pieces are dropped).
    pieces = data.filter(d => d.src).map(pieceFromData);
    redraw();
  });

  socket.on('add', d => {
    const p = pieceFromData(d);
    if (p.solo) pieces.push(p); else pieces.unshift(p);
    redraw();
  });

  socket.on('move', d => {
    const p = pieces.find(p => p.id === d.id);
    if (p) { p.x = d.x; p.y = d.y; redraw(); }
  });

  socket.on('remove', id => {
    pieces = pieces.filter(p => p.id !== id);
    redraw();
  });
}

function sendLayout() {
  socket.emit('layout', pieces.map(pieceData));
}