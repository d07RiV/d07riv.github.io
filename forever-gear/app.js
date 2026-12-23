;(function () {
  const data = window.GEAR_DATA
  const { SLOTS, rank, bestSet, rankEnchants } = window.GearEngine
  const $ = (id) => document.getElementById(id)

  // ---- Definitions ----

  // key: [label, short label]
  const STATS = {
    str: ['Strength', 'Str'], agi: ['Agility', 'Agi'], sta: ['Stamina', 'Sta'],
    int: ['Intellect', 'Int'], spi: ['Spirit', 'Spi'],
    hit: ['Hit (1%)', '% hit'], crit: ['Crit (1%)', '% crit'], haste: ['Haste (1%)', '% haste'],
    ap: ['Attack power', 'AP'], rap: ['Ranged attack power', 'RAP'], fap: ['Feral attack power', 'feral AP'],
    exp: ['Less dodge/parry (1%)', '% less dodge/parry'], wdmg: ['Weapon damage', 'weapon dmg'],
    mhdps: ['Main hand DPS', 'DPS'], ohdps: ['Off hand DPS', 'DPS'], rdps: ['Ranged / wand DPS', 'DPS'],
    mhspeed: ['Main hand speed (sec)', 'speed'], ohspeed: ['Off hand speed (sec)', 'speed'], rspeed: ['Ranged speed (sec)', 'speed'],
    sd: ['Spell damage', 'spell dmg'], heal: ['Healing', 'healing'], mp5: ['Mana per 5 sec', 'mp5'], mana: ['Mana', 'mana'], spen: ['Spell penetration', 'spell pen'],
    sdFire: ['Fire damage', 'fire dmg'], sdFrost: ['Frost damage', 'frost dmg'], sdArcane: ['Arcane damage', 'arcane dmg'],
    sdShadow: ['Shadow damage', 'shadow dmg'], sdNature: ['Nature damage', 'nature dmg'], sdHoly: ['Holy damage', 'holy dmg'],
    armor: ['Armor', 'armor'], def: ['Defense', 'def'], dodge: ['Dodge (1%)', '% dodge'], parry: ['Parry (1%)', '% parry'],
    block: ['Block (1%)', '% block'], bv: ['Block value', 'block value'], hp: ['Health', 'health'], hp5: ['Health per 5 sec', 'hp5'],
    rFire: ['Fire resistance', 'fire res'], rFrost: ['Frost resistance', 'frost res'], rNature: ['Nature resistance', 'nature res'],
    rShadow: ['Shadow resistance', 'shadow res'], rArcane: ['Arcane resistance', 'arcane res'],
    sk0: ['Axes', 'axe skill'], sk1: ['Two-handed axes', '2H axe skill'], sk2: ['Bows', 'bow skill'], sk3: ['Guns', 'gun skill'],
    sk4: ['Maces', 'mace skill'], sk5: ['Two-handed maces', '2H mace skill'], sk6: ['Polearms', 'polearm skill'],
    sk7: ['Swords', 'sword skill'], sk8: ['Two-handed swords', '2H sword skill'], sk10: ['Staves', 'staff skill'],
    sk13: ['Fist weapons', 'fist skill'], sk15: ['Daggers', 'dagger skill'], sk18: ['Crossbows', 'crossbow skill'],
    apHumanoid: ['AP vs Humanoids', 'AP vs Humanoids'], apBeast: ['AP vs Beasts', 'AP vs Beasts'],
    apUndead: ['AP vs Undead', 'AP vs Undead'], apDemon: ['AP vs Demons', 'AP vs Demons'],
    apElemental: ['AP vs Elementals', 'AP vs Elementals'], apDragonkin: ['AP vs Dragonkin', 'AP vs Dragonkin']
  }
  const GROUPS = [
    ['Attributes', ['str', 'agi', 'sta', 'int', 'spi'], true],
    ['General', ['hit', 'crit', 'haste'], true],
    ['Physical', ['ap', 'rap', 'fap', 'exp', 'wdmg', 'mhdps', 'ohdps', 'rdps', 'mhspeed', 'ohspeed', 'rspeed']],
    ['Spells', ['sd', 'heal', 'mp5', 'mana', 'spen', 'sdFire', 'sdFrost', 'sdArcane', 'sdShadow', 'sdNature', 'sdHoly']],
    ['Defense', ['armor', 'def', 'dodge', 'parry', 'block', 'bv', 'hp', 'hp5', 'rFire', 'rFrost', 'rNature', 'rShadow', 'rArcane']],
    ['Weapon skill', Object.keys(STATS).filter((k) => /^sk\d/.test(k))],
    ['Against creature types', Object.keys(STATS).filter((k) => /^ap[A-Z]/.test(k))]
  ]
  const KINDS = {
    quest: 'Quests', dungeon: 'Dungeons', drop: 'Creature drops', world: 'World drops',
    craft: 'Crafted', vendor: 'Vendors', rep: 'Reputation', pvp: 'PvP', event: 'Events', other: 'Other', unknown: 'Unknown source'
  }
  const WEAPONS = {
    '2.0': 'Axes', '2.1': 'Two-handed axes', '2.4': 'Maces', '2.5': 'Two-handed maces', '2.7': 'Swords', '2.8': 'Two-handed swords',
    '2.15': 'Daggers', '2.13': 'Fist weapons', '2.6': 'Polearms', '2.10': 'Staves', '2.2': 'Bows', '2.18': 'Crossbows',
    '2.3': 'Guns', '2.16': 'Thrown', '2.19': 'Wands', '4.6': 'Shields'
  }
  const FX = [[1, 'Use'], [2, 'Proc'], [4, 'Equip']]
  const PAGE = 5

  // ---- State: the address bar holds the current search, localStorage the rest ----

  const STORE = 'forever-gear'
  const saved = (() => {
    try {
      return JSON.parse(localStorage.getItem(STORE)) ?? {}
    } catch {
      return {}
    }
  })()
  const state = {
    cls: 1, level: 60, faction: 'A',
    weights: {}, // class ID -> {stat: weight}
    kinds: { unknown: false }, raids: {}, weapons: {}, professions: {}, quality: 1, dualWield: true, excluded: [],
    released: [], // raids already ticked for being released; untick them and they stay off
    ...saved
  }
  for (const [k, , released] of data.raids)
    if (released && !state.released.includes(k)) {
      state.raids[k] = true
      state.released.push(k)
    }
  const expanded = {} // slot and tab -> number of rows shown
  const tabs = {} // slot -> 'items' (default) or 'enchants'

  function readHash() {
    const p = new URLSearchParams(location.hash.slice(1))
    if (data.classes.some((c) => c.id === +p.get('c'))) state.cls = +p.get('c')
    if (+p.get('l')) state.level = Math.min(60, Math.max(1, +p.get('l')))
    if (/^[AH]$/.test(p.get('f') ?? '')) state.faction = p.get('f')
    if (p.has('w')) {
      const w = {}
      for (const part of p.get('w').split(',')) {
        const [k, v] = part.split(':')
        if (STATS[k] && Number.isFinite(+v)) w[k] = +v
      }
      state.weights[state.cls] = w
    }
  }
  let written = ''
  function save() {
    const w = Object.entries(weights()).map(([k, v]) => `${k}:${v}`).join(',')
    written = `#c=${state.cls}&l=${state.level}&f=${state.faction}&w=${w}`
    history.replaceState(null, '', written)
    try {
      localStorage.setItem(STORE, JSON.stringify(state))
    } catch {}
  }
  const weights = () => (state.weights[state.cls] ??= {})
  const cls = () => data.classes.find((c) => c.id === state.cls)

  // ---- DOM helpers ----

  function el(tag, props = {}, ...children) {
    const e = document.createElement(tag)
    for (const [k, v] of Object.entries(props)) {
      if (v === undefined) continue
      if (k === 'class') e.className = v
      else if (k.startsWith('on')) e.addEventListener(k.slice(2), v)
      else if (k in e) e[k] = v
      else e.setAttribute(k, v)
    }
    e.append(...children.filter((c) => c !== undefined && c !== null && c !== ''))
    return e
  }
  const icon = (name, size = 'medium') =>
    el('img', { class: 'icon', src: `https://wow.zamimg.com/images/wow/icons/${size}/${name}.jpg`, alt: '', loading: 'lazy' })
  const num = (v) => (Math.round(v * 100) / 100).toLocaleString('en-US')
  const fmt = (v) => v.toLocaleString('en-US', { maximumFractionDigits: 1 })

  let timer
  function changed() {
    save()
    clearTimeout(timer)
    timer = setTimeout(renderResults, 120)
  }

  // ---- Controls ----

  function renderControls() {
    $('classes').replaceChildren(
      ...data.classes.map((c) =>
        el('label', { title: c.name },
          el('input', {
            type: 'radio', name: 'class', checked: c.id === state.cls, 'aria-label': c.name,
            onchange: () => {
              state.cls = c.id
              renderControls()
              changed()
            }
          }),
          icon(c.icon)
        )
      )
    )
    for (const r of document.getElementsByName('faction')) r.checked = r.value === state.faction
    $('level').value = state.level
    $('quality').value = state.quality

    const w = weights()
    $('weights').replaceChildren(
      ...GROUPS.map(([title, keys, primary]) => {
        // Weapon skills the class can never use, and feral attack power, are noise.
        const usable = keys.filter((k) => {
          const skill = k.match(/^sk(\d+)$/)
          if (skill) return cls().prof['2.' + skill[1]] !== undefined
          if (k === 'fap') return state.cls === 11
          return !/^oh/.test(k) || cls().dualWield !== undefined
        })
        const active = usable.filter((k) => w[k]).length
        return el('details', { open: primary || active > 0 },
          el('summary', {}, title, active ? el('span', { class: 'count' }, ` ${active}`) : ''),
          el('div', { class: 'grid' },
            ...usable.map((k) =>
              el('label', { class: w[k] ? 'set' : '' }, el('span', {}, STATS[k][0]),
                el('input', {
                  type: 'number', step: 'any', value: w[k] ?? '', placeholder: '0',
                  oninput: (e) => {
                    const v = e.target.valueAsNumber
                    if (Number.isFinite(v) && v !== 0) w[k] = v
                    else delete w[k]
                    e.target.parentNode.className = w[k] ? 'set' : ''
                    changed()
                  }
                })
              )
            )
          )
        )
      })
    )

    const check = (label, checked, set) =>
      el('label', {}, el('input', {
        type: 'checkbox', checked,
        onchange: (e) => {
          set(e.target.checked)
          changed()
        }
      }), label)
    $('kinds').replaceChildren(
      ...Object.entries(KINDS).map(([k, label]) =>
        check(label, state.kinds[k] !== false, (v) => (state.kinds[k] = v))
      )
    )
    $('raids').replaceChildren(
      ...data.raids.map(([k, label]) => check(label, !!state.raids[k], (v) => (state.raids[k] = v)))
    )
    $('weapons').replaceChildren(
      ...Object.entries(WEAPONS)
        .filter(([k]) => cls().prof[k] !== undefined)
        .map(([k, label]) => check(label, state.weapons[k] !== false, (v) => (state.weapons[k] = v))),
      cls().dualWield !== undefined ? check('Dual wield', state.dualWield, (v) => (state.dualWield = v)) : ''
    )
    $('professions').replaceChildren(
      ...Object.entries(data.professions).map(([k, label]) =>
        check(label, !!state.professions[k], (v) => (state.professions[k] = v))
      )
    )
    renderHidden()
  }

  function renderHidden() {
    const items = [...data.items, ...data.enchants].filter((i) => state.excluded.includes(i.id))
    $('hidden').replaceChildren(
      ...(items.length
        ? [
            el('div', { class: 'head' }, el('h2', {}, 'Hidden'),
              el('button', { type: 'button', class: 'link', onclick: () => setHidden([]) }, 'Show all')),
            ...items.map((i) =>
              el('div', { class: 'hidden-item' }, el('span', { class: 'q' + i.q }, i.n),
                el('button', {
                  type: 'button', class: 'link',
                  onclick: () => setHidden(state.excluded.filter((x) => x !== i.id))
                }, 'Show')))
          ]
        : [])
    )
  }
  function setHidden(list) {
    state.excluded = list
    renderHidden()
    changed()
  }

  document.getElementsByName('faction').forEach((r) =>
    r.addEventListener('change', () => {
      state.faction = r.value
      changed()
    })
  )
  $('level').addEventListener('input', (e) => {
    const v = Math.floor(e.target.valueAsNumber)
    if (v >= 1 && v <= 60) {
      state.level = v
      changed()
    }
  })
  $('level').addEventListener('change', (e) => (e.target.value = state.level))
  $('quality').addEventListener('change', (e) => {
    state.quality = +e.target.value
    changed()
  })
  const setRaids = (on) => {
    state.raids = on ? Object.fromEntries(data.raids.map(([k]) => [k, true])) : {}
    renderControls()
    changed()
  }
  $('raids-all').addEventListener('click', () => setRaids(true))
  $('raids-none').addEventListener('click', () => setRaids(false))
  $('clear').addEventListener('click', () => {
    state.weights[state.cls] = {}
    renderControls()
    changed()
  })
  window.addEventListener('hashchange', () => {
    if (location.hash === written) return
    readHash()
    renderControls()
    changed()
  })

  // ---- Results ----

  function itemLink(entry, size) {
    const { item, suffix } = entry
    const bonus = suffix ? '?bonus=' + suffix.id : ''
    return el('a', {
      class: 'item q' + item.q, target: '_blank', rel: 'noopener',
      href: `https://www.wowhead.com/forever/item=${item.id}${bonus}`
    }, icon(item.i, size), el('span', {}, suffix ? `${item.n} ${suffix.name}` : item.n))
  }

  function enchantLink(e, size) {
    return el('a', {
      class: 'item ench q' + e.q, target: '_blank', rel: 'noopener',
      href: 'https://www.wowhead.com/forever/' + (e.it ? 'item=' + e.it : 'spell=' + e.sp)
    }, icon(e.i, size), el('span', {}, e.n))
  }
  const statText = (k, v) => (STATS[k][1][0] === '%' ? num(v) + STATS[k][1] : `${num(v)} ${STATS[k][1]}`)
  /** Everything the enchant gives; most give one thing. */
  function enchantStats(e) {
    const stats = Object.entries(e.s)
    const group = (keys, label) => {
      const v = e.s[keys[0]]
      if (!v || keys.some((k) => e.s[k] !== v)) return ''
      for (const k of keys) stats.splice(stats.findIndex(([key]) => key === k), 1)
      return `${num(v)} ${label}`
    }
    return [
      e.w ? `${e.w} ${e.rg ? 'ranged ' : ''}weapon dmg` : '',
      group(['str', 'agi', 'sta', 'int', 'spi'], 'all stats'),
      group(['rFire', 'rFrost', 'rNature', 'rShadow', 'rArcane'], 'all res'),
      group(['ap', 'rap'], 'AP'),
      group(['sd', 'heal'], 'spell power'),
      ...stats.map(([k, v]) => statText(k, v))
    ].filter(Boolean).join(', ')
  }

  /** The weighted stats of the item, biggest contribution first. */
  function statLine(entry, slot) {
    const { item, suffix } = entry
    const w = weights()
    const stats = { ...item.s }
    for (const k in suffix?.stats ?? {}) stats[k] = (stats[k] ?? 0) + suffix.stats[k]
    const hand = { mainhand: 'mh', twohand: 'mh', offhand: 'oh', ranged: 'r' }[slot]
    if (hand && item.d) stats[hand + 'dps'] = item.d
    if (hand && item.v && item.d) stats[hand + 'speed'] = item.v
    return Object.entries(stats)
      .filter(([k]) => w[k])
      .sort((a, b) => Math.abs(b[1] * w[b[0]]) - Math.abs(a[1] * w[a[0]]))
      .map(([k, v]) => statText(k, v))
      .join(', ')
  }

  function sourceLine(item, sources) {
    const shown = sources.slice(0, 2).map((s) => {
      const url = s.q ? 'quest=' + s.q : s.s ? 'spell=' + s.s : s.p ? 'npc=' + s.p : ''
      const text = s.z ? `${s.n}, ${s.z}` : s.n
      const body = url
        ? el('a', { href: 'https://www.wowhead.com/forever/' + url, target: '_blank', rel: 'noopener' }, text)
        : text
      return el('span', { class: 'src' }, el('b', {}, KIND_LABEL[s.k]), ' ', body)
    })
    if (!sources.length) shown.push(el('span', { class: 'src' }, el('b', {}, 'Unknown source')))
    if (sources.length > 2) shown.push(el('span', { class: 'src' }, `+${sources.length - 2} more`))
    if (item.e) shown.push(el('span', { class: 'src req' }, 'Requires ' + item.e))
    return shown
  }
  const KIND_LABEL = {
    quest: 'Quest', dungeon: 'Dungeon', raid: 'Raid', drop: 'Drop', world: 'World', craft: 'Crafted',
    vendor: 'Vendor', rep: 'Reputation', pvp: 'PvP', event: 'Event', other: 'Other'
  }

  function badges(item) {
    const out = FX.filter(([bit]) => item.x & bit).map(([, label]) =>
      el('span', { class: 'badge', title: `Has ${label === 'Equip' ? 'an equip' : label === 'Use' ? 'a use' : 'a proc'} effect that is not included in the score` }, label)
    )
    if (item.sp) return out
    if (item.b === 2) out.push(el('span', { class: 'badge boe', title: 'Binds when equipped' }, 'BoE'))
    if (item.z) out.push(el('span', { class: 'badge', title: `Part of ${data.sets[item.z]}. Set bonuses are not included in the score` }, 'Set'))
    return out
  }

  const hideButton = (x) =>
    el('button', {
      type: 'button', class: 'hide', title: 'Hide this', 'aria-label': 'Hide ' + x.n,
      onclick: () => setHidden([...state.excluded, x.id])
    }, '×')

  const itemRow = (slot, entry, chosen) =>
    el('li', { class: chosen ? 'chosen' : '' },
      el('div', { class: 'line' },
        itemLink(entry, 'medium'), ...badges(entry.item),
        el('span', { class: 'score' }, fmt(entry.score)), hideButton(entry.item)),
      el('div', { class: 'sub' }, el('span', { class: 'ilvl' }, `Item level ${entry.item.l}`), statLine(entry, slot.key)),
      el('div', { class: 'sub' }, ...sourceLine(entry.item, entry.sources))
    )

  const enchantRow = ({ enchant: e, score, sources, host, onChosen }, chosen) =>
    el('li', { class: chosen ? 'chosen' : '' },
      el('div', { class: 'line' },
        enchantLink(e, 'medium'), ...badges(e),
        el('span', { class: 'score' }, score > 0 ? fmt(score) : '–'), hideButton(e)),
      el('div', { class: 'sub' }, enchantStats(e),
        e.il ? el('span', { class: 'cond' }, `Item level ${e.il}+`) : '',
        onChosen ? '' : el('span', { class: 'cond' }, `Scored for ${host.item.n}`)),
      el('div', { class: 'sub' }, ...sourceLine(e, sources))
    )

  function renderSlot(slot, list, enchants, entry, chosen) {
    const onEnchants = tabs[slot.key] === 'enchants' && enchants.length > 0
    const view = slot.key + (onEnchants ? ':enchants' : '')
    const all = onEnchants ? enchants : list
    const limit = expanded[view] ?? PAGE
    const rows = all.slice(0, limit).map((x) =>
      onEnchants ? enchantRow(x, x.onChosen && entry?.ench?.enchant === x.enchant) : itemRow(slot, x, chosen.has(x))
    )
    const tab = (key, label, on) =>
      el('button', {
        type: 'button', role: 'tab', id: `tab-${slot.key}-${key}`, class: 'tab', 'aria-selected': String(on), tabIndex: on ? 0 : -1,
        'aria-controls': 'list-' + slot.key,
        onclick: () => showTab(slot.key, key),
        onkeydown: (e) => {
          if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') showTab(slot.key, key === 'items' ? 'enchants' : 'items')
        }
      }, label)
    const listing = el('div', { id: 'list-' + slot.key },
      rows.length ? el('ol', {}, ...rows) : el('p', { class: 'note' }, 'No matching items.'))
    if (enchants.length) {
      listing.setAttribute('role', 'tabpanel')
      listing.setAttribute('aria-labelledby', `tab-${slot.key}-${onEnchants ? 'enchants' : 'items'}`)
    }
    return el('section', { class: 'slot', id: 'slot-' + slot.key },
      el('div', { class: 'slothead' },
        el('h2', {}, slot.name),
        enchants.length
          ? el('div', { class: 'tabs', role: 'tablist', 'aria-label': slot.name },
              tab('items', 'Items', !onEnchants), tab('enchants', 'Enchants', onEnchants))
          : ''),
      listing,
      all.length > limit
        ? el('button', {
            type: 'button', class: 'more',
            onclick: () => {
              expanded[view] = limit + 15
              renderResults()
            }
          }, `Show more (${all.length - limit})`)
        : '',
      rows.length > PAGE
        ? el('button', {
            type: 'button', class: 'more',
            onclick: () => {
              delete expanded[view]
              renderResults()
              // The list got shorter, so its top may be far above by now.
              const section = $('slot-' + slot.key)
              if (section.getBoundingClientRect().top < 0) section.scrollIntoView()
              section.querySelector('.more').focus({ preventScroll: true })
            }
          }, 'Show less')
        : ''
    )
  }
  function showTab(slot, key) {
    tabs[slot] = key
    renderResults()
    $(`tab-${slot}-${key}`)?.focus({ preventScroll: true })
  }
  /** From the best set to the slot's list. */
  function goTo(slot, key) {
    tabs[slot] = key
    renderResults()
    $('slot-' + slot)?.scrollIntoView({ behavior: 'smooth' })
  }

  function renderResults() {
    const w = weights()
    const main = $('results')
    if (!Object.keys(w).length) {
      main.replaceChildren(
        el('div', { class: 'empty' },
          el('h2', {}, 'Enter stat weights to find gear'),
          el('p', {}, 'A weight is how much one point of a stat is worth to you. Items are ranked by the sum of their stats times your weights.'),
          el('p', { class: 'note' }, `${data.items.length.toLocaleString('en-US')} items, data from ${data.built}.`))
      )
      return
    }
    const opt = {
      cls: cls(), level: state.level, faction: state.faction, weights: w,
      kinds: state.kinds, raids: state.raids, weapons: state.weapons, professions: state.professions,
      minQuality: state.quality, dualWield: state.dualWield, excluded: new Set(state.excluded)
    }
    const ranked = rank(data, opt)
    const best = bestSet(ranked)
    const enchants = rankEnchants(data, opt, ranked, best.set)
    const chosen = new Set(best.set.map((s) => s.entry))
    const totals = Object.entries(best.stats).filter(([k]) => STATS[k])
    const order = Object.keys(STATS)
    totals.sort((a, b) => order.indexOf(a[0]) - order.indexOf(b[0]))

    main.replaceChildren(
      el('section', { class: 'best' },
        el('div', { class: 'head' }, el('h2', {}, 'Best set'), el('span', { class: 'total' }, fmt(best.score))),
        el('ul', { class: 'set' },
          ...best.set.map(({ slot, name, entry }) =>
            el('li', {},
              el('button', { type: 'button', class: 'slotname', onclick: () => goTo(slot, 'items') }, name),
              el('div', { class: 'pick' },
                el('div', { class: 'line' },
                  entry ? itemLink(entry, 'small') : el('span', { class: 'note' }, 'None'),
                  el('span', { class: 'score' }, entry ? fmt(entry.score) : '')),
                entry?.ench
                  ? el('div', { class: 'line enchline' },
                      enchantLink(entry.ench.enchant, 'small'),
                      el('span', { class: 'score' }, fmt(entry.ench.score)))
                  : '')
            )
          )
        ),
        el('p', { class: 'totals' }, ...totals.map(([k, v]) =>
          el('span', { class: w[k] ? 'on' : '' }, statText(k, v))))
      ),
      el('div', { class: 'slots' }, ...SLOTS.map((s) =>
        renderSlot(s, ranked[s.key], enchants[s.key], best.set.find((x) => x.slot === s.key)?.entry, chosen)))
    )
    window.$WowheadPower?.refreshLinks?.()
  }

  readHash()
  renderControls()
  renderResults()
})()
