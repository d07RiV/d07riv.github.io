// Filtering and scoring. No DOM access, so it also runs under Node (scripts/engine.test.mjs).
;(function (root) {
  const SLOTS = [
    { key: 'head', name: 'Head', types: [1] },
    { key: 'neck', name: 'Neck', types: [2] },
    { key: 'shoulder', name: 'Shoulders', types: [3] },
    { key: 'back', name: 'Back', types: [16] },
    { key: 'chest', name: 'Chest', types: [5, 20] },
    { key: 'wrist', name: 'Wrists', types: [9] },
    { key: 'hands', name: 'Hands', types: [10] },
    { key: 'waist', name: 'Waist', types: [6] },
    { key: 'legs', name: 'Legs', types: [7] },
    { key: 'feet', name: 'Feet', types: [8] },
    { key: 'finger', name: 'Fingers', types: [11], count: 2 },
    { key: 'trinket', name: 'Trinkets', types: [12], count: 2 },
    { key: 'mainhand', name: 'Main hand', types: [13, 21] },
    { key: 'offhand', name: 'Off hand', types: [13, 22, 14, 23] },
    { key: 'twohand', name: 'Two-hand', types: [17] },
    { key: 'ranged', name: 'Ranged / relic', types: [15, 25, 26, 28] }
  ]
  const SLOT_DPS = { mainhand: 'mhdps', offhand: 'ohdps', twohand: 'mhdps', ranged: 'rdps' }
  const SLOT_SPEED = { mainhand: 'mhspeed', offhand: 'ohspeed', twohand: 'mhspeed', ranged: 'rspeed' }
  /** How far above the player a creature can be and still be a sensible source. */
  const DROP_LEVELS = 5
  const DROPS = new Set(['drop', 'world', 'dungeon', 'raid'])

  const round = (v) => Math.round(v * 100) / 100

  /** Stats of a random suffix on an item with the given stat budget. */
  function suffixStats(statMap, stats, points) {
    const out = {}
    for (const [stat, alloc] of stats) {
      const [keys, rating = 1] = statMap[stat]
      const value = Math.round((alloc * points) / 10000) / rating
      for (const k of keys) out[k] = round((out[k] ?? 0) + value)
    }
    return out
  }

  /** Whether the class can equip this kind of item at this level. */
  function canEquip(cls, level, item) {
    if (item.c && !(item.c & (1 << (cls.id - 1)))) return false
    // Rings, trinkets, off-hand items and miscellaneous weapons need no proficiency.
    if (item.k === '4.0' || item.k === '2.14') return true
    // Cloaks are cloth, which everyone can wear.
    const need = cls.prof[item.k]
    return need !== undefined && need <= level
  }

  /** The item's sources that the player can use under the current filters. */
  function usableSources(item, opt) {
    return item.o.filter(
      (s) =>
        // Raid loot, quests and crafts need the raids they come from; those have their own switches.
        (s.k === 'raid' || opt.kinds[s.k] !== false) &&
        (s.d ?? []).every((any) => any.some((raid) => opt.raids?.[raid])) &&
        (!s.f || s.f === opt.faction) &&
        (!s.c || s.c & (1 << (opt.cls.id - 1))) &&
        (s.l === undefined ||
          // Tradeable items can be bought, whatever drops them.
          (item.b === 2 && item.r && !s.q) ||
          s.l <= opt.level + (DROPS.has(s.k) && !s.q ? DROP_LEVELS : 0))
    )
  }

  function eligible(item, opt) {
    if ((item.r ?? 0) > opt.level) return false
    if (item.f && item.f !== opt.faction) return false
    if (item.p && !opt.professions[item.p]) return false
    if (item.q < (opt.minQuality ?? 1)) return false
    if (opt.excluded?.has(item.id)) return false
    if (!canEquip(opt.cls, opt.level, item)) return false
    if (item.k.startsWith('2.') && opt.weapons[item.k] === false) return false
    // Items without any recorded source are only shown on request.
    if (!item.o.length) return opt.kinds.unknown === true
    return true
  }

  const statScore = (stats, weights) => {
    let total = 0
    for (const k in stats) if (weights[k]) total += stats[k] * weights[k]
    return total
  }

  function scoreItem(data, item, slot, opt) {
    const w = opt.weights
    let score = statScore(item.s, w)
    if (item.d && SLOT_DPS[slot]) score += item.d * (w[SLOT_DPS[slot]] ?? 0)
    if (item.v && SLOT_SPEED[slot]) score += item.v * (w[SLOT_SPEED[slot]] ?? 0)
    let suffix
    if (item.w) {
      for (const [id, name, stats] of data.suffixes[item.w]) {
        const st = suffixStats(data.statMap, stats, item.y)
        const v = statScore(st, w)
        if (!suffix || v > suffix.score) suffix = { id, name, stats: st, score: v }
      }
      if (suffix && suffix.score > 0) score += suffix.score
      else suffix = undefined
    }
    return { item, score, suffix }
  }

  // ---- Enchants ----

  /** The enchants the player can get. */
  function eligibleEnchants(data, opt) {
    const out = []
    for (const e of data.enchants ?? []) {
      if ((e.r ?? 0) > opt.level || (e.p && !opt.professions[e.p]) || opt.excluded?.has(e.id)) continue
      if (e.c && !(e.c & (1 << (opt.cls.id - 1)))) continue
      const sources = usableSources(e, opt)
      if (sources.length) out.push({ enchant: e, sources })
    }
    return out
  }

  /** Whether the enchant can be put on the item. */
  function fits(e, item) {
    const [cls, sub] = item.k.split('.')
    return (
      e.k === +cls &&
      (!e.sm || (e.sm & (1 << sub)) !== 0) &&
      (!e.tm || (e.tm & (1 << item.t)) !== 0) &&
      (!e.il || item.l >= e.il)
    )
  }

  function scoreEnchant(e, item, slot, opt) {
    const w = opt.weights
    let score = 0
    // Scopes only help those who shoot: hunters, and anyone who gives ranged stats a weight.
    if (!e.rg || opt.cls.id === 3 || w.rdps || w.rap) score += statScore(e.s, w)
    if (e.w) {
      // Weapon damage is worth more on a fast weapon.
      const dps = w[SLOT_DPS[slot]]
      if (dps && item.v) score += (e.w / item.v) * dps
      else if (!e.rg) score += e.w * (w.wdmg ?? 0)
    }
    return score
  }

  const slotMask = (slot) => slot.types.reduce((m, t) => m | (1 << t), 0)
  /** Enchants that may go on some item type of the slot. */
  const forSlot = (enchants, slot) => enchants.filter(({ enchant: e }) => !e.tm || e.tm & slotMask(slot))

  function bestEnchant(enchants, item, slot, opt) {
    let best
    for (const { enchant, sources } of enchants) {
      if (!fits(enchant, item)) continue
      const score = scoreEnchant(enchant, item, slot, opt)
      if (score > 0 && score > (best?.score ?? 0)) best = { enchant, sources, score }
    }
    return best
  }

  /**
   * The enchants for every slot, scored for the item of the best set or, if they do not fit it, the best
   * item they fit. Those with effects that have no score come last.
   */
  function rankEnchants(data, opt, ranked, set) {
    const all = eligibleEnchants(data, opt)
    const result = {}
    for (const slot of SLOTS) {
      const list = byTotal(ranked[slot.key])
      const chosen = set.find((s) => s.slot === slot.key)?.entry ?? list[0]
      const out = []
      for (const { enchant, sources } of chosen ? forSlot(all, slot) : []) {
        const host = fits(enchant, chosen.item) ? chosen : list.find((x) => fits(enchant, x.item))
        if (!host) continue
        const score = scoreEnchant(enchant, host.item, slot.key, opt)
        if (score > 0 || (score === 0 && enchant.x)) out.push({ enchant, sources, score, host, onChosen: host === chosen })
      }
      out.sort((a, b) => b.score - a.score || a.enchant.n.localeCompare(b.enchant.n))
      result[slot.key] = out
    }
    return result
  }

  /** Ranked candidates for every slot, each with its best enchant. */
  function rank(data, opt) {
    const byType = new Map()
    for (const item of data.items) {
      if (!eligible(item, opt)) continue
      const sources = usableSources(item, opt)
      if (item.o.length && !sources.length) continue
      if (!byType.has(item.t)) byType.set(item.t, [])
      byType.get(item.t).push({ item, sources })
    }
    const canDual =
      opt.dualWield !== false && opt.cls.dualWield !== undefined && opt.cls.dualWield <= opt.level
    const enchants = eligibleEnchants(data, opt)
    const result = {}
    for (const slot of SLOTS) {
      const own = forSlot(enchants, slot)
      const list = []
      for (const t of slot.types) {
        const weapon = t === 13 || t === 22
        if (slot.key === 'offhand' && weapon && !canDual) continue
        for (const { item, sources } of byType.get(t) ?? []) {
          const r = scoreItem(data, item, slot.key, opt)
          if (r.score <= 0) continue
          const ench = bestEnchant(own, item, slot.key, opt)
          list.push({ ...r, sources, ench, total: r.score + (ench?.score ?? 0) })
        }
      }
      list.sort((a, b) => b.score - a.score || b.item.l - a.item.l)
      result[slot.key] = list
    }
    return result
  }

  /** Sorted by the value including the enchant. */
  const byTotal = (list) => [...list].sort((a, b) => b.total - a.total)

  const conflict = (a, b, duplicates) =>
    (a.item.id === b.item.id && (!duplicates || a.item.u)) || (a.item.g && a.item.g === b.item.g)

  function bestPair(listA, listB, duplicates) {
    let best
    const top = (list) => [...byTotal(list).slice(0, 12), undefined]
    for (const a of top(listA)) {
      for (const b of top(listB)) {
        if (a && b && conflict(a, b, duplicates)) continue
        const score = (a?.total ?? 0) + (b?.total ?? 0)
        if (!best || score > best.score) best = { a, b, score }
      }
    }
    return best
  }

  /** The best item for each slot, ignoring limits that span slots. */
  function pick(ranked) {
    const set = []
    const add = (slot, name, entry) => set.push({ slot, name, entry })
    for (const slot of SLOTS) {
      const list = ranked[slot.key]
      if (['mainhand', 'offhand', 'twohand', 'ranged'].includes(slot.key)) continue
      if (slot.count === 2) {
        const p = bestPair(list, list, false)
        const pair = [p.a, p.b].sort((x, y) => (y?.score ?? 0) - (x?.score ?? 0))
        const name = slot.key === 'finger' ? 'Ring' : 'Trinket'
        add(slot.key, name + ' 1', pair[0])
        add(slot.key, name + ' 2', pair[1])
      } else add(slot.key, slot.name, byTotal(list)[0])
    }
    const dual = bestPair(ranked.mainhand, ranked.offhand, true)
    const two = byTotal(ranked.twohand)[0]
    if (two && two.total > dual.score) add('twohand', 'Two-hand', two)
    else {
      add('mainhand', 'Main hand', dual.a)
      add('offhand', 'Off hand', dual.b)
    }
    add('ranged', 'Ranged / relic', byTotal(ranked.ranged)[0])
    return { set, score: set.reduce((t, s) => t + (s.entry?.total ?? 0), 0) }
  }

  /** The best complete set, honoring unique items, limits and weapon setups. */
  function bestSet(ranked) {
    let best = pick(ranked)
    const seen = new Set()
    for (;;) {
      // "Unique-Equipped: X (1)" allows one item of a category over all slots.
      const limited = best.set.filter((s) => s.entry?.item.g && !seen.has(s.entry.item.g))
      const clash = limited.find((s, i) => limited.findIndex((o) => o.entry.item.g === s.entry.item.g) !== i)
      if (!clash) break
      const group = clash.entry.item.g
      seen.add(group)
      // Try keeping each of the clashing items, with the rest of the category removed.
      const keep = limited.filter((s) => s.entry.item.g === group)
      let found
      for (const { slot, entry } of keep) {
        const reduced = {}
        for (const key in ranked)
          reduced[key] = ranked[key].filter((e) => e.item.g !== group || (key === slot && e === entry))
        const option = { ...pick(reduced), ranked: reduced }
        if (!found || option.score > found.score) found = option
      }
      best = found
      ranked = found.ranked
    }
    const stats = {}
    for (const { entry } of best.set) {
      if (!entry) continue
      const damage = entry.ench?.enchant.w
      for (const src of [entry.item.s, entry.suffix?.stats, entry.ench?.enchant.s, damage && { wdmg: damage }])
        for (const k in src ?? {}) stats[k] = round((stats[k] ?? 0) + src[k])
    }
    return { set: best.set, stats, score: best.score }
  }

  root.GearEngine = { SLOTS, rank, bestSet, rankEnchants, fits, scoreItem, suffixStats, canEquip, usableSources, eligible }
})(typeof window !== 'undefined' ? window : globalThis)
