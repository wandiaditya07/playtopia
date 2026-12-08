/**
 * Aggregates active ticket rows so group orders ("Rombongan", both MASTER_QR
 * and INDIVIDUAL_TICKETS) appear as a single Parent row with full slot tracking.
 */

export function buildMasterSlots(groupInfo) {
  const total = Math.max(1, Number(groupInfo?.total_quota) || 1)
  const recorded = Array.isArray(groupInfo?.slots) ? groupInfo.slots : []
  const bySlot = new Map(recorded.map(s => [Number(s.slot), s]))
  const parentName = groupInfo?.parent_name || 'Rombongan'
  const out = []

  for (let i = 1; i <= total; i++) {
    const existing = bySlot.get(i)
    if (existing) {
      out.push(existing)
    } else {
      out.push({
        slot: i,
        label: `${parentName} #${i}`,
        status: 'unused',
        first_in_at: null,
        last_out_at: null,
        reentries_used: 0
      })
    }
  }
  return out
}

export function aggregateGroupRows(rows) {
  if (!Array.isArray(rows)) return []
  const result = []
  const individualGroups = new Map()

  for (const row of rows) {
    const gi = row?.group_info
    if (!gi) {
      result.push({
        ...row,
        is_group_row: false,
        active_headcount: 1
      })
      continue
    }

    if (gi.pass_mode === 'MASTER_QR') {
      const slots = buildMasterSlots(gi)
      result.push({
        ...row,
        is_group_row: true,
        visitor_name: gi.parent_name || row.visitor_name,
        active_headcount: Number(gi.inside_count) || 0,
        group_summary: { ...gi, slots },
        child_tickets: []
      })
      continue
    }

    const key = `ord-${row.order_id || row.id}`
    if (!individualGroups.has(key)) {
      individualGroups.set(key, [])
    }
    individualGroups.get(key).push(row)
  }

  for (const siblings of individualGroups.values()) {
    const first = siblings[0]
    const gi = first.group_info || {}
    const totalQuota = Math.max(siblings.length, Number(gi.total_quota) || siblings.length)
    const insideCount = siblings.filter(t => t.status === 'active').length
    const anyUnpaidOvertime = siblings.some(t => (t.is_overtime || t.live_is_overtime) && t.overtime_paid !== 1)
    const anyOvertimePaid = siblings.some(t => t.overtime_paid === 1) && !anyUnpaidOvertime
    const minRemainingMin = Math.min(...siblings.map(t => Number(t.remaining_minutes ?? 0)))
    const maxOtMin = Math.max(0, ...siblings.map(t => Number(t.calculated_overtime_minutes ?? t.live_overtime_minutes) || 0))
    const hasLiveSec = typeof first.live_remaining_seconds === 'number'
    const minLiveSec = hasLiveSec ? Math.min(...siblings.map(t => Number(t.live_remaining_seconds ?? 0))) : undefined

    const withStart = siblings.filter(t => t.start_time).sort((a, b) => new Date(a.start_time) - new Date(b.start_time))
    const withExpiry = siblings.filter(t => t.expiry_time).sort((a, b) => new Date(a.expiry_time) - new Date(b.expiry_time))

    result.push({
      ...first,
      is_group_row: true,
      visitor_name: gi.parent_name || first.visitor_name,
      ticket_code: `${siblings.length} QR (${first.ticket_code})`,
      start_time: withStart[0]?.start_time || first.start_time,
      expiry_time: withExpiry[0]?.expiry_time || first.expiry_time,
      remaining_minutes: minRemainingMin,
      ...(hasLiveSec ? {
        live_remaining_seconds: minLiveSec,
        live_is_overtime: anyUnpaidOvertime,
        live_overtime_minutes: maxOtMin
      } : {}),
      is_overtime: anyUnpaidOvertime,
      overtime_paid: anyOvertimePaid ? 1 : 0,
      calculated_overtime_minutes: maxOtMin,
      overtime_fee: siblings.find(t => (t.is_overtime || t.live_is_overtime) && t.overtime_paid !== 1)?.overtime_fee || 0,
      overtime_total_group_fee: siblings
        .filter(t => (t.is_overtime || t.live_is_overtime) && t.overtime_paid !== 1)
        .reduce((s, t) => s + (Number(t.overtime_fee) || 0), 0),
      active_headcount: insideCount,
      group_summary: {
        ...gi,
        pass_mode: 'INDIVIDUAL_TICKETS',
        total_quota: totalQuota,
        inside_count: insideCount,
        entered_count: Math.max(insideCount, Number(gi.entered_count) || insideCount),
        remaining_quota: Math.max(0, totalQuota - insideCount)
      },
      child_tickets: siblings
    })
  }

  return result
}
