// Matrix rain behind the page. About a quarter of the columns are classic
// pixel-block rain. The rest are ours: hex noise, real block hashes from Verus
// and Ethereum, and now and then a hidden phrase written in binary, hex or
// base64, for anyone who stops to decode it.
(function () {
  var canvas = document.querySelector("canvas.matrix")
  if (!canvas || !canvas.getContext) return
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return

  var ctx = canvas.getContext("2d")

  // Short words only in binary: eight digits per letter makes long columns.
  var BINARY = ["NATI", "LUX", "OWL", "EYE", "1776"]
  var PHRASES = [
    "NOVUS ORDO SECLORUM",
    "ANNUIT COEPTIS",
    "SAPERE AUDE",
    "PER ME CAECI VIDENT",
    "PERFECTIBILISTS",
    "MINERVAL",
    "OWL OF MINERVA",
    "LOOK WITHIN",
    "ILLUMINATI 1776",
    "FIND THE LIGHT"
  ]
  var HEX = "0123456789abcdef"
  var hashes = []

  function pick(list) { return list[Math.floor(Math.random() * list.length)] }
  function between(a, b) { return a + Math.random() * (b - a) }

  function toBinary(text) {
    return text.split("").map(function (c) { return ("0000000" + c.charCodeAt(0).toString(2)).slice(-8) }).join("")
  }
  function toHex(text) {
    return text.split("").map(function (c) { return c.charCodeAt(0).toString(16) }).join("")
  }
  function noise(n) {
    var s = ""
    for (var i = 0; i < n; i++) s += HEX[Math.floor(Math.random() * 16)]
    return s
  }

  // What the next column will spell, top to bottom.
  function nextText() {
    var roll = Math.random()
    if (roll < .1) return { text: toBinary(pick(BINARY)), hidden: true }
    if (roll < .2) return { text: btoa(pick(PHRASES)), hidden: true }
    if (roll < .27) return { text: toHex(pick(PHRASES)), hidden: true }
    if (roll < .45 && hashes.length) return { text: pick(hashes), hidden: false }
    return { text: noise(Math.floor(between(10, 30))), hidden: false }
  }

  var size, rowH, colW, rows, columns, width, height, ratio

  // Share of columns that fall as plain pixel blocks instead of characters.
  // Phones get more of them: the screen is narrow, so the rain needs more lanes
  // filled and more blocks to read as rain at all.
  var BLOCKS = .23
  var phone = false
  function blockShare() { return phone ? .4 : BLOCKS }
  var BLOCK_ALPHA = { 4: .45, 6: .7, 8: 1 }

  function spawn(col, now, first) {
    col.wait = now + (first ? 0 : phone ? between(150, 1500) : between(400, 4000))
    col.last = now
    col.top = 0
    if (Math.random() < blockShare()) {
      col.kind = "blocks"
      col.w = pick([4, 6, 8])
      col.cell = col.w + 2
      col.alpha = BLOCK_ALPHA[col.w]
      col.trail = Math.floor(between(60, 280) / col.cell)
      col.step = between(50, 75)
      col.head = first ? -Math.floor(Math.random() * (height / col.cell)) : -1
      // The gaps in the trail jump every so often, so the "code" keeps changing.
      col.recode = pick([600, 900, 1300])
      col.shift = 0
      col.recoded = now
      return
    }
    col.kind = "text"
    var next = nextText()
    col.text = next.text
    col.hidden = next.hidden
    col.head = first ? -Math.floor(Math.random() * rows) : -1
    col.step = between(55, 130)
    // A hidden phrase keeps its whole length lit, so it can be read at once.
    col.trail = next.hidden ? next.text.length + 4 : Math.floor(between(8, 22))
  }

  function drawBlocks(col, now) {
    if (now - col.recoded >= col.recode) {
      col.shift = (col.shift + 2) % 6
      col.recoded = now
    }
    var x = col.x - col.w / 2
    for (var age = col.trail; age >= 0; age--) {
      var k = col.head - age
      if (k < 0) continue
      var y = k * col.cell
      if (y > height) continue
      if (age === 0) {
        // Bright leading block that twinkles.
        ctx.fillStyle = "rgba(255, 255, 255, " + (Math.floor(now / 100) % 2 ? .55 : 1) * col.alpha + ")"
        ctx.shadowColor = "rgba(255, 255, 255, .85)"
        ctx.shadowBlur = 8
        ctx.fillRect(x, y, col.w, col.w)
        ctx.shadowBlur = 0
        continue
      }
      // Runs of five blocks with a gap between runs, fading toward the top.
      if ((age + col.shift) % 7 >= 5) continue
      ctx.fillStyle = "rgba(255, 255, 255, " + (.6 * (1 - age / (col.trail + 1)) * col.alpha).toFixed(3) + ")"
      ctx.fillRect(x, y, col.w, col.w)
    }
  }

  function setup() {
    ratio = Math.min(window.devicePixelRatio || 1, 2)
    width = window.innerWidth
    height = window.innerHeight
    canvas.width = Math.round(width * ratio)
    canvas.height = Math.round(height * ratio)
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
    phone = width < 700
    size = phone ? 12 : 14
    rowH = Math.round(size * 1.2)
    colW = phone ? size * 1.8 : size * 1.9
    rows = Math.ceil(height / rowH) + 1
    var count = Math.floor(width / colW)
    var now = performance.now()
    columns = []
    for (var i = 0; i < count; i++) {
      // Leave about half the lanes empty so the rain stays light. Phones keep
      // more lanes, since their screen has so few to begin with.
      if (Math.random() < (phone ? .25 : .5)) continue
      var col = { x: Math.round(i * colW + colW / 2) }
      spawn(col, now, true)
      columns.push(col)
    }
  }

  function draw(now) {
    ctx.clearRect(0, 0, width, height)
    ctx.font = size + "px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace"
    ctx.textAlign = "center"
    ctx.textBaseline = "top"

    for (var c = 0; c < columns.length; c++) {
      var col = columns[c]
      if (now < col.wait) continue
      while (now - col.last >= col.step) {
        col.head++
        col.last += col.step
        // Noise flickers now and then. Hidden phrases never change.
        if (col.kind === "text" && !col.hidden && Math.random() < .08) {
          var at = Math.floor(Math.random() * col.text.length)
          col.text = col.text.slice(0, at) + HEX[Math.floor(Math.random() * 16)] + col.text.slice(at + 1)
        }
      }

      if (col.kind === "blocks") {
        drawBlocks(col, now)
        if ((col.head - col.trail) * col.cell > height) spawn(col, now, false)
        continue
      }

      var end = Math.min(col.head, col.text.length - 1)
      for (var k = end; k >= 0 && col.head - k <= col.trail; k--) {
        var y = (col.top + k) * rowH
        if (y > height) continue
        var age = col.head - k
        if (age === 0) {
          ctx.fillStyle = "rgba(255, 255, 255, 1)"
        } else {
          ctx.fillStyle = "rgba(255, 255, 255, " + (0.75 * (1 - age / (col.trail + 1))).toFixed(3) + ")"
        }
        ctx.fillText(col.text[k], col.x, y)
      }

      // Fully drained, or fell off the bottom: start a new column later.
      if (col.head - (col.text.length - 1) > col.trail || (col.top + col.head - col.trail) * rowH > height) {
        spawn(col, now, false)
      }
    }
    requestAnimationFrame(draw)
  }

  // Real block hashes, handed over by chain.js once it has them.
  function addHashes(list) {
    // Only well-formed 64-digit hex hashes make it into the rain.
    (Array.isArray(list) ? list : []).forEach(function (h) {
      if (typeof h !== "string" || !/^(0x)?[0-9a-f]{64}$/i.test(h)) return
      h = h.replace(/^0x/i, "").toLowerCase()
      if (hashes.indexOf(h) < 0) hashes.push(h)
    })
  }
  addHashes(window.natiHashes)
  window.addEventListener("nati:hashes", function (e) { addHashes(e.detail) })

  var lastWidth = window.innerWidth
  var timer = null
  window.addEventListener("resize", function () {
    clearTimeout(timer)
    timer = setTimeout(function () {
      // A phone's address bar only changes the height: keep the columns.
      if (window.innerWidth === lastWidth) {
        height = window.innerHeight
        canvas.height = Math.round(height * ratio)
        ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
        rows = Math.ceil(height / rowH) + 1
        return
      }
      lastWidth = window.innerWidth
      setup()
    }, 150)
  })

  setup()
  requestAnimationFrame(draw)
})()
