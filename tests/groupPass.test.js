import assert from 'node:assert/strict'
import test from 'node:test'
import {
  createInitialGroupState,
  processMasterGroupEntry,
  processMasterGroupExit,
  parseBookingNotes,
  serializeBookingNotes,
  buildGroupSummary
} from '../backend/src/services/groupPass.js'
import { aggregateGroupRows } from '../src/utils/groupVisitors.js'

test('MASTER_QR admits 1..30 quota under Parent and blocks participant #31', () => {
  let state = createInitialGroupState({
    parentName: 'SDN 1 Depok',
    totalQuota: 30,
    passMode: 'MASTER_QR',
    masterTicketCode: 'GRP-1208-ABCD1234'
  })

  for (let i = 1; i <= 30; i++) {
    const res = processMasterGroupEntry(state, {
      ticketStatus: i === 1 ? 'unused' : 'active',
      hasStarted: i > 1,
      isExpired: false,
      nowIso: `2026-12-08T03:${String(i).padStart(2, '0')}:00.000Z`
    })
    assert.equal(res.allowed, true)
    assert.equal(res.shouldActivateTicket, i === 1)
    assert.equal(res.slot.slot, i)
    assert.equal(res.slot.label, `SDN 1 Depok #${i}`)
    state = res.nextGroup
  }

  assert.equal(state.entered_count, 30)
  assert.equal(state.inside_count, 30)
  assert.equal(state.slots.length, 30)

  const blocked = processMasterGroupEntry(state, {
    ticketStatus: 'active',
    hasStarted: true,
    isExpired: false,
    nowIso: '2026-12-08T03:35:00.000Z'
  })
  assert.equal(blocked.allowed, false)
  assert.equal(blocked.denyReason, 'QUOTA_EXCEEDED')
})

test('MASTER_QR toilet exit and return does not consume new quota slot', () => {
  let state = createInitialGroupState({
    parentName: 'SDN 1 Depok',
    totalQuota: 5,
    passMode: 'MASTER_QR'
  })

  // 2 peserta masuk
  state = processMasterGroupEntry(state, { ticketStatus: 'unused', hasStarted: false, isExpired: false, nowIso: '2026-12-08T03:00:00Z' }).nextGroup
  state = processMasterGroupEntry(state, { ticketStatus: 'active', hasStarted: true, isExpired: false, nowIso: '2026-12-08T03:01:00Z' }).nextGroup
  assert.equal(state.entered_count, 2)
  assert.equal(state.inside_count, 2)

  // 1 keluar toilet
  const outToilet = processMasterGroupExit(state, {
    ticketStatus: 'active',
    exitType: 'TOILET',
    maxReentry: 2,
    nowIso: '2026-12-08T03:10:00Z'
  })
  assert.equal(outToilet.allowed, true)
  assert.equal(outToilet.exitMode, 'TOILET')
  state = outToilet.nextGroup
  assert.equal(state.inside_count, 1)
  assert.equal(state.toilet_out_count, 1)

  // Masuk kembali dari toilet -> tetap entered_count = 2
  const backIn = processMasterGroupEntry(state, {
    ticketStatus: 'active',
    hasStarted: true,
    isExpired: false,
    maxReentry: 2,
    nowIso: '2026-12-08T03:15:00Z'
  })
  assert.equal(backIn.allowed, true)
  assert.equal(backIn.entryKind, 'TOILET_RETURN')
  state = backIn.nextGroup
  assert.equal(state.entered_count, 2)
  assert.equal(state.inside_count, 2)
  assert.equal(state.toilet_out_count, 0)
})

test('MASTER_QR overtime enforces per-person fee and consumes paid overtime credits one by one', () => {
  let state = createInitialGroupState({
    parentName: 'SDN 1 Depok',
    totalQuota: 3,
    passMode: 'MASTER_QR'
  })
  for (let i = 1; i <= 3; i++) {
    state = processMasterGroupEntry(state, {
      ticketStatus: i === 1 ? 'unused' : 'active',
      hasStarted: i > 1,
      isExpired: false,
      nowIso: '2026-12-08T03:00:00Z'
    }).nextGroup
  }
  // 1 selesai sebelum overtime
  state = processMasterGroupExit(state, {
    ticketStatus: 'active',
    exitType: 'FINISH',
    isOvertime: false,
    nowIso: '2026-12-08T03:50:00Z'
  }).nextGroup
  assert.equal(state.inside_count, 2)

  // 2 orang tersisa lewat waktu -> ditolak dengan total 2 x 50.000
  const denyOt = processMasterGroupExit(state, {
    ticketStatus: 'active',
    exitType: 'FINISH',
    isOvertime: true,
    overtimeMinutes: 20,
    unitOvertimeFee: 50000,
    nowIso: '2026-12-08T04:20:00Z'
  })
  assert.equal(denyOt.allowed, false)
  assert.equal(denyOt.denyReason, 'OVERTIME')
  assert.equal(denyOt.overtimeDetails.unit_fee, 50000)
  assert.equal(denyOt.overtimeDetails.inside_count, 2)
  assert.equal(denyOt.overtimeDetails.total_group_fee, 100000)

  // Bayar overtime 1 orang saja
  state.overtime_paid_credits = 1
  const allowFirst = processMasterGroupExit(state, {
    ticketStatus: 'active',
    exitType: 'FINISH',
    isOvertime: true,
    overtimeMinutes: 20,
    unitOvertimeFee: 50000,
    nowIso: '2026-12-08T04:21:00Z'
  })
  assert.equal(allowFirst.allowed, true)
  assert.equal(allowFirst.allCompleted, false)
  state = allowFirst.nextGroup
  assert.equal(state.inside_count, 1)
  assert.equal(state.overtime_paid_credits, 0)

  // Orang terakhir belum bayar -> ditolak lagi (unit 50.000 x 1)
  const denyLast = processMasterGroupExit(state, {
    ticketStatus: 'active',
    exitType: 'FINISH',
    isOvertime: true,
    overtimeMinutes: 21,
    unitOvertimeFee: 50000,
    nowIso: '2026-12-08T04:22:00Z'
  })
  assert.equal(denyLast.allowed, false)
  assert.equal(denyLast.overtimeDetails.total_group_fee, 50000)

  // Bayar orang terakhir -> keluar -> allCompleted = true
  state.overtime_paid_credits = 1
  const allowLast = processMasterGroupExit(state, {
    ticketStatus: 'active',
    exitType: 'FINISH',
    isOvertime: true,
    overtimeMinutes: 21,
    unitOvertimeFee: 50000,
    nowIso: '2026-12-08T04:23:00Z'
  })
  assert.equal(allowLast.allowed, true)
  assert.equal(allowLast.allCompleted, true)
})

test('serializeBookingNotes and parseBookingNotes round-trip agreed total & note', () => {
  const encoded = serializeBookingNotes(1500000, 'Rombongan TK B')
  const parsed = parseBookingNotes(encoded)
  assert.equal(parsed.totalAmount, 1500000)
  assert.equal(parsed.noteText, 'Rombongan TK B')
  assert.deepEqual(parseBookingNotes('Catatan lama biasa'), {
    totalAmount: null,
    noteText: 'Catatan lama biasa'
  })
})

test('aggregateGroupRows collapses both MASTER_QR and INDIVIDUAL_TICKETS into parent rows', () => {
  const masterState = createInitialGroupState({
    parentName: 'SDN 1 Depok',
    totalQuota: 30,
    passMode: 'MASTER_QR'
  })
  const afterOne = processMasterGroupEntry(masterState, {
    ticketStatus: 'unused',
    hasStarted: false,
    isExpired: false,
    nowIso: '2026-12-08T03:00:00Z'
  }).nextGroup

  const rows = [
    {
      id: 10,
      order_id: 100,
      ticket_code: 'GRP-1208-01',
      visitor_name: 'SDN 1 Depok',
      status: 'active',
      remaining_minutes: 55,
      group_info: buildGroupSummary(afterOne)
    },
    {
      id: 11,
      order_id: 101,
      ticket_code: 'TCK-1208-01',
      visitor_name: 'TK Harapan #1',
      status: 'active',
      remaining_minutes: 40,
      group_info: { parent_name: 'TK Harapan', pass_mode: 'INDIVIDUAL_TICKETS', total_quota: 5 }
    },
    {
      id: 12,
      order_id: 101,
      ticket_code: 'TCK-1208-02',
      visitor_name: 'TK Harapan #2',
      status: 'active',
      remaining_minutes: 42,
      group_info: { parent_name: 'TK Harapan', pass_mode: 'INDIVIDUAL_TICKETS', total_quota: 5 }
    },
    {
      id: 13,
      order_id: 102,
      ticket_code: 'TCK-1208-99',
      visitor_name: 'Budi',
      status: 'active',
      remaining_minutes: 30,
      group_info: null
    }
  ]

  const aggregated = aggregateGroupRows(rows)
  assert.equal(aggregated.length, 3)
  assert.equal(aggregated[0].group_summary.slots.length, 30)
  assert.equal(aggregated[0].active_headcount, 1)
  assert.equal(aggregated[1].visitor_name, 'Budi')
  assert.equal(aggregated[2].visitor_name, 'TK Harapan')
  assert.equal(aggregated[2].active_headcount, 2)
  assert.equal(aggregated[2].child_tickets.length, 2)
})
