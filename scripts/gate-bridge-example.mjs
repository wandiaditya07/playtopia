#!/usr/bin/env node
/**
 * Playtopia POS - Template Bridge Hardware Turnstile Gate (Siap Pakai Vendor)
 *
 * Cara pakai di PC Kasir / Mini-PC Turnstile (Node.js 18+):
 *   POS_API_URL="http://127.0.0.1:8080/api/v1" \
 *   GATE_API_KEY="ptg_isi_api_key_dari_dashboard" \
 *   GATE_CODE="GATE-IN-01" \
 *   GATE_DIRECTION="IN" \
 *   node scripts/gate-bridge-example.mjs
 *
 * Opsional pemicu relay fisik (jika ada utilitas CLI / webhook lokal):
 *   RELAY_COMMAND="curl -s http://192.168.1.50/relay/open"
 *
 * Uji cepat tanpa scanner fisik:
 *   GATE_API_KEY="ptg_..." node scripts/gate-bridge-example.mjs --test TCK-1125-XXXXXXXX
 */

import readline from 'node:readline';
import { exec } from 'node:child_process';

const POS_API_URL = (process.env.POS_API_URL || 'http://127.0.0.1:8080/api/v1').replace(/\/+$/, '');
const GATE_API_KEY = process.env.GATE_API_KEY || '';
const GATE_CODE = process.env.GATE_CODE || 'GATE-IN-01';
const GATE_DIRECTION = (process.env.GATE_DIRECTION || 'IN').toUpperCase() === 'OUT' ? 'OUT' : 'IN';
const EXIT_TYPE = (process.env.EXIT_TYPE || 'FINISH').toUpperCase() === 'TOILET' ? 'TOILET' : 'FINISH';
const RELAY_COMMAND = process.env.RELAY_COMMAND || '';
const HEARTBEAT_MS = Number(process.env.HEARTBEAT_MS || 60000);

if (!GATE_API_KEY) {
  console.error('[ERROR] GATE_API_KEY wajib diisi. Buat/salin dari menu "Perangkat Gate" (/app/gates) di Web Admin.');
  process.exit(1);
}

const headers = {
  'Content-Type': 'application/json',
  'x-gate-key': GATE_API_KEY
};

async function sendHeartbeat() {
  try {
    const res = await fetch(`${POS_API_URL}/gate/heartbeat`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ gate_id: GATE_CODE, direction: GATE_DIRECTION })
    });
    const data = await res.json();
    if (res.ok && data.success) {
      console.log(`[HEARTBEAT OK] ${data.gate_code} (${data.server_time})`);
    } else {
      console.warn(`[HEARTBEAT WARN] ${res.status}:`, data.message || data);
    }
  } catch (err) {
    console.warn(`[HEARTBEAT ERROR] ${err.message}`);
  }
}

function triggerPhysicalRelay(durationMs) {
  if (!RELAY_COMMAND) {
    console.log(`[RELAY MOCK] OPEN_GATE selama ${durationMs} ms (isi env RELAY_COMMAND untuk alat relay fisik).`);
    return;
  }
  exec(RELAY_COMMAND, (err, stdout, stderr) => {
    if (err) {
      console.error(`[RELAY EXEC ERROR] ${err.message}`);
      return;
    }
    if (stdout) console.log('[RELAY STDOUT]', stdout.trim());
    if (stderr) console.warn('[RELAY STDERR]', stderr.trim());
  });
}

async function verifyCredential(code) {
  const clean = String(code || '').trim();
  if (!clean) return;
  try {
    const res = await fetch(`${POS_API_URL}/gate/verify-access`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        gate_id: GATE_CODE,
        direction: GATE_DIRECTION,
        exit_type: EXIT_TYPE,
        credential_type: clean.startsWith('TCK-') ? 'QR' : 'RFID',
        credential_value: clean
      })
    });
    const json = await res.json();
    console.log(`[SCAN RESULT] code=${clean} status=${json.status} action=${json.action} msg="${json.message}"`);
    if (json.action === 'OPEN_GATE') {
      triggerPhysicalRelay(json.relay_duration_ms || 10000);
    }
  } catch (err) {
    console.error(`[SCAN ERROR] ${err.message}`);
  }
}

const testArgIdx = process.argv.indexOf('--test');
if (testArgIdx !== -1 && process.argv[testArgIdx + 1]) {
  await sendHeartbeat();
  await verifyCredential(process.argv[testArgIdx + 1]);
  process.exit(0);
}

console.log(`=== Playtopia Gate Bridge Aktif ===`);
console.log(`API: ${POS_API_URL} | Gate: ${GATE_CODE} (${GATE_DIRECTION})`);
console.log(`Siap menerima input scanner (QR/RFID)...\n`);

await sendHeartbeat();
setInterval(sendHeartbeat, HEARTBEAT_MS);

const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
rl.on('line', line => {
  verifyCredential(line);
});
