(function () {
  // Switch for the live Verus numbers: basket cards and ID prices. Verus DeFi
  // is back online, so it is on. Set it to false to fall back to the
  // placeholders written in index.html. Ethereum data stays live either way.
  var VERUS_LIVE = true

  var VRSC = "i5w5MuNik5NtLcYmNzcvaoixooEebB6MGV"
  var NATI_VETH = "iL62spNN42Vqdxh8H5nrfNe8d6Amsnfkdx"
  var NATI_TOKEN = "0x0B9aE6b1D4f0EEeD904D1CEF68b9bd47499f3fFF"
  var VERUS_PROXY = "0x4f14E88B5037F0cA24348Fa707E4A7Ee5318d9d5"
  var UNI_PAIR = "0x33A93Bd484053615933502Cb1299f77dE48036C8"
  var WETH = "0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2"

  // Everything below comes from outside APIs, so it is checked before use:
  // numbers must be finite and not negative, big integers must be plain
  // digits, IDs and hashes must have the right shape. Names shown on the page
  // come only from this file, never from a response.
  var VERUS_ID = /^i[1-9A-HJ-NP-Za-km-z]{33}$/
  var HASH = /^(0x)?[0-9a-f]{64}$/i
  function num(v) {
    var n = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : NaN
    return Number.isFinite(n) && n >= 0 ? n : null
  }
  function whole(v) {
    var n = num(v)
    return n != null && Math.floor(n) === n ? n : null
  }
  function big(v) {
    return typeof v === "string" && /^\d{1,80}$/.test(v) ? BigInt(v) : null
  }

  function fmt(n) {
    var abs = Math.abs(n)
    var digits = abs >= 10000 ? 0 : abs >= 1 ? 2 : 6
    return new Intl.NumberFormat("en-US", { maximumFractionDigits: digits }).format(n)
  }

  function verus(method, params) {
    return fetch("https://api.verus.services", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jsonrpc: "1.0", id: "nati", method: method, params: params })
    }).then(function (res) {
      if (!res.ok) throw new Error("verus")
      return res.json()
    }).then(function (data) {
      if (data.error) throw new Error(data.error.message || "verus")
      return data.result
    })
  }

  // id is the basket we asked for. The response must be about that basket.
  function fillBasket(currency, id) {
    if (!currency || currency.currencyid !== id) return
    var list = document.querySelector('[data-basket="' + id + '"]')
    if (!list) return
    var state = currency.bestcurrencystate || {}
    var reserves = Array.isArray(state.reservecurrencies) ? state.reservecurrencies : []
    var byId = {}
    reserves.forEach(function (row) {
      if (row && typeof row.currencyid === "string" && VERUS_ID.test(row.currencyid)) byId[row.currencyid] = row
    })

    // Fill only the cells written in index.html.
    list.querySelectorAll("[data-field]").forEach(function (cell) {
      var field = cell.getAttribute("data-field")
      var value = field === "supply" ? num(state.supply) : byId[field] ? num(byId[field].reserves) : null
      if (value != null) cell.textContent = fmt(value)
    })

    var price = list.parentElement.querySelector("[data-price]")
    var vrscPrice = byId[VRSC] && num(byId[VRSC].priceinreserve)
    var natiPrice = byId[NATI_VETH] && num(byId[NATI_VETH].priceinreserve)
    if (price && vrscPrice && natiPrice) {
      price.textContent = "1 NATI.vETH ≈ " + fmt(vrscPrice / natiPrice) + " VRSC"
    }
    fillIdCard(currency, id, byId)
    return whole(currency.bestheight)
  }

  // Sub-ID price. idimportfees, read in satoshis, is the index into the
  // basket's currencies list of the reserve the fee is priced in.
  var NAMES = {}
  NAMES[VRSC] = "VRSC"
  NAMES[NATI_VETH] = "NATI.vETH"
  NAMES["iS8TfRPfVpKo5FVfSUzfHBQxo9KuzpnqLU"] = "tBTC.vETH"
  NAMES["i9nwxtKuVYX4MSbeULLiK2ttVi6rUEhh4X"] = "vETH"

  // VRSC in dollars, from the DAI reserve of the Bridge.vETH basket.
  var BRIDGE = "i3f7tSctFkiPpiedY8QR5Tep9p4qDVebDx"
  var DAI = "iGBs4DWztRNvNEJBt4mqHszLxfKTNHTkhM"
  var usdPerVrsc = null

  function readUsd(bridge) {
    var rows = ((bridge || {}).bestcurrencystate || {}).reservecurrencies || []
    if (!Array.isArray(rows)) return
    var vrsc = rows.find(function (r) { return r && r.currencyid === VRSC })
    var dai = rows.find(function (r) { return r && r.currencyid === DAI })
    var vrscPrice = vrsc && num(vrsc.priceinreserve)
    var daiPrice = dai && num(dai.priceinreserve)
    if (vrscPrice && daiPrice) usdPerVrsc = daiPrice / vrscPrice
  }

  function fmt2(n) {
    return new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 }).format(n)
  }

  function usd(n) {
    return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(n)
  }

  function fmt4(n) {
    return new Intl.NumberFormat("en-US", { maximumSignificantDigits: 4 }).format(n)
  }

  // The fee is priced in one of the basket's reserves (NATI.vETH) but paid in
  // the basket's own token, converted at the basket's price. The token's name
  // is written on the card in index.html.
  // The fee splits into (levels + 2) equal shares. A referral takes one share
  // off the price and pays one share to each referrer, up to `levels` names
  // back along the chain. A buyer who owns k of those names gets k shares
  // back, so the card shows that net cost in one row per k, under the plain
  // referral price.
  function fillIdCard(currency, id, byId) {
    var card = document.querySelector('[data-id-card="' + id + '"]')
    var fee = num(currency.idregistrationfees)
    if (!card || !fee) return
    var index = Math.round((num(currency.idimportfees) || 0) * 1e8)
    var list = Array.isArray(currency.currencies) ? currency.currencies : []
    var feeId = index < list.length ? list[index] : null
    var unit = NAMES[feeId]
    if (!unit) return
    var levels = whole(currency.idreferrallevels)
    if (levels == null || levels > 10) return
    var share = fee / (levels + 2)
    var referrals = (currency.options & 8) !== 0

    var vrscPer = null
    var feeRow = byId[feeId]
    var vrscRow = byId[VRSC]
    var feePrice = feeRow && num(feeRow.priceinreserve)
    var vrscPrice = vrscRow && num(vrscRow.priceinreserve)
    if (feeId === VRSC) vrscPer = 1
    else if (feePrice && vrscPrice) vrscPer = vrscPrice / feePrice

    // What an amount of the fee currency comes to in the basket's own token.
    var token = card.getAttribute("data-id-token")
    function inToken(amount) {
      return token && feePrice ? fmt4(amount / feePrice) + " " + token : null
    }

    // "≈ 0.0244 NATI · $0.28 · 0.53 VRSC" for an amount of the fee currency.
    // It is empty until the prices are known, and the page hides an empty line.
    function approx(amount) {
      var parts = []
      if (inToken(amount)) parts.push(inToken(amount))
      if (vrscPer != null && usdPerVrsc != null) parts.push(usd(amount * vrscPer * usdPerVrsc))
      if (vrscPer != null) parts.push(fmt2(amount * vrscPer) + " VRSC")
      return parts.length ? "≈ " + parts.join(" · ") : ""
    }

    function set(field, text) {
      var el = card.querySelector('[data-id-field="' + field + '"]')
      if (el) el.textContent = text
    }
    set("fee", fmt(fee))
    set("unit", unit)
    if (inToken(fee)) set("token", "≈ " + inToken(fee))
    set("referral", referrals ? fmt(fee - share) + " " + unit : "Off")
    set("referral-est", referrals ? approx(fee - share) : "")
    if (vrscPer != null) set("vrsc", "≈ " + fmt2(fee * vrscPer))
    if (vrscPer != null && usdPerVrsc != null) set("usd", "≈ " + usd(fee * vrscPer * usdPerVrsc))
    if (feeId === NATI_VETH) set("nati", "≈ " + fmt(fee * 10000))
    if (usdPerVrsc != null) {
      var dollars = document.querySelector("[data-id-dollars]")
      if (dollars) dollars.textContent = "Dollar and VRSC values are estimates from live Verus basket prices."
    }

    // Rebuild the "of your own" rows from the chain's levels, after the
    // referral row. With referrals off there are none.
    var referralCell = card.querySelector('[data-id-field="referral"]')
    var last = referralCell && referralCell.closest("li")
    if (!last) return
    card.querySelectorAll("[data-id-step]").forEach(function (row) { row.remove() })
    if (!referrals) return
    for (var k = 1; k <= levels; k++) {
      var amount = fee - share * (k + 1)
      var label = levels === 1 ? "With your own referral" : k === 1 ? "With 1 referral of your own" : "With " + k + " of your own"
      var row = document.createElement("li")
      row.className = "id-price"
      row.setAttribute("data-id-step", "")
      var name = document.createElement("span")
      name.textContent = label
      var value = document.createElement("b")
      var top = document.createElement("span")
      top.textContent = fmt(amount) + " " + unit
      var est = document.createElement("small")
      est.textContent = approx(amount)
      value.append(top, est)
      row.append(name, " ", value)
      last.after(row)
      last = row
    }
  }

  function loadBaskets() {
    if (!VERUS_LIVE) return
    var ids = ["iRt7tpLewArQnRddBVFARGKJStK6w5pDmC", "iH37kRsdfoHtHK5TottP1Yfq8hBSHz9btw"]
    var bridge = verus("getcurrency", [BRIDGE]).then(readUsd).catch(function () {})
    return Promise.all(ids.map(function (id) {
      return Promise.all([verus("getcurrency", [id]), bridge]).then(function (pair) { return fillBasket(pair[0], id) })
    })).then(function (heights) {
      var height = heights.filter(Boolean).sort(function (a, b) { return b - a })[0]
      var note = document.querySelector("[data-verus-note]")
      if (note && height) {
        note.textContent = "Live from the Verus chain at block " + new Intl.NumberFormat("en-US").format(height) + "."
      }
    }).catch(function () {})
  }

  function fmtWhole(wei) {
    return new Intl.NumberFormat("en-US").format(wei / (10n ** 18n))
  }

  // Block hashes for the matrix rain (assets/js/matrix.js).
  window.natiHashes = window.natiHashes || []
  function shareHash(hash) {
    if (typeof hash !== "string" || !HASH.test(hash)) return
    window.natiHashes.push(hash)
    window.dispatchEvent(new CustomEvent("nati:hashes", { detail: [hash] }))
  }

  // Latest Ethereum block, for the "live from" notes under Ethereum data.
  var ethHeight = null
  function ethBlock() {
    if (!ethHeight) {
      ethHeight = fetch("https://eth.blockscout.com/api/v2/main-page/blocks")
        .then(function (res) {
          if (!res.ok) throw new Error("block")
          return res.json()
        })
        .then(function (rows) {
          if (!Array.isArray(rows)) return null
          rows.slice(0, 3).forEach(function (row) { if (row) shareHash(row.hash) })
          return rows[0] ? whole(rows[0].height) : null
        })
        .catch(function () { return null })
    }
    return ethHeight
  }

  function markEthLive(note) {
    if (!note) return
    ethBlock().then(function (height) {
      note.textContent = height
        ? "Live from the Ethereum chain at block " + new Intl.NumberFormat("en-US").format(height) + "."
        : "Live from the Ethereum chain."
    })
  }

  function loadSplit() {
    var root = document.querySelector(".chain-split")
    if (!root) return
    var tokenUrl = "https://eth.blockscout.com/api/v2/tokens/" + NATI_TOKEN
    var balanceUrl = "https://eth.blockscout.com/api/v2/addresses/" + VERUS_PROXY + "/token-balances"
    return Promise.all([
      fetch(tokenUrl).then(function (res) { if (!res.ok) throw new Error("token"); return res.json() }),
      fetch(balanceUrl).then(function (res) { if (!res.ok) throw new Error("balance"); return res.json() })
    ]).then(function (pair) {
      var info = pair[0] || {}
      var balances = Array.isArray(pair[1]) ? pair[1] : []
      var total = big(info.total_supply)
      var row = balances.find(function (item) {
        return item && item.token && typeof item.token.address_hash === "string" &&
          item.token.address_hash.toLowerCase() === NATI_TOKEN.toLowerCase()
      })
      if (!row || !total) return
      var locked = big(row.value)
      if (locked == null || locked > total) return
      var onEth = total - locked
      var ethPct = Number(onEth * 10000n / total) / 100
      var verusPct = Number(locked * 10000n / total) / 100
      root.querySelector("[data-eth-amt]").textContent = fmtWhole(onEth)
      root.querySelector("[data-verus-amt]").textContent = fmtWhole(locked)
      root.querySelector("[data-eth-pct]").textContent = ethPct.toFixed(1) + "%"
      root.querySelector("[data-verus-pct]").textContent = verusPct.toFixed(1) + "%"
      root.querySelector("[data-eth-bar]").style.width = ethPct + "%"
      markEthLive(root.querySelector("[data-eth-note]"))
    }).catch(function () {})
  }

  function fmtUnits(wei) {
    var scale = 10n ** 12n
    var whole = wei / (10n ** 18n)
    var frac = (wei % (10n ** 18n)) / scale
    return fmt(Number(whole) + Number(frac) / 1e6)
  }

  function loadEthPool() {
    var list = document.querySelector("[data-eth-pool]")
    if (!list) return
    return fetch("https://eth.blockscout.com/api/v2/addresses/" + UNI_PAIR + "/token-balances")
      .then(function (res) {
        if (!res.ok) throw new Error("pool")
        return res.json()
      })
      .then(function (rows) {
        function weiOf(addr) {
          var row = (Array.isArray(rows) ? rows : []).find(function (item) {
            return item && item.token && typeof item.token.address_hash === "string" &&
              item.token.address_hash.toLowerCase() === addr.toLowerCase()
          })
          return row ? big(row.value) : null
        }
        var natiWei = weiOf(NATI_TOKEN)
        var ethWei = weiOf(WETH)
        if (natiWei == null || ethWei == null || ethWei === 0n) return
        var natiCell = list.querySelector('[data-field="nati"]')
        var ethCell = list.querySelector('[data-field="eth"]')
        if (natiCell) natiCell.textContent = fmtUnits(natiWei)
        if (ethCell) ethCell.textContent = fmtUnits(ethWei)
        var price = document.querySelector("[data-eth-price]")
        if (price) price.textContent = "1 ETH ≈ " + fmt(Number(natiWei / ethWei)) + " NATI"
        var article = list.closest(".market-eth")
        markEthLive(article && article.nextElementSibling && article.nextElementSibling.matches("[data-eth-note]") ? article.nextElementSibling : null)
      })
      .catch(function () {})
  }

  loadBaskets()
  loadSplit()
  loadEthPool()
  ethBlock()
  verus("getbestblockhash", []).then(shareHash).catch(function () {})
})()
