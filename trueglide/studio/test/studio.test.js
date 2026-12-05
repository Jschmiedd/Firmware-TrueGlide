// Tests de TrueGlide Studio : node --test trueglide/studio/test/studio.test.js
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const T = require('../js/tune.js');
const A = require('../js/analyse.js');
const N = require('../js/nav.js');
const DB = require('../js/settings_db.js');
const CARTES = require('../js/cartes.js');

const base = { kv: 1350, cellules: 6, masse: 950, style: 'freestyle', qualite: 'normal', pwmEsc: 24, bidir: true };

test('tous les réglages proposés existent dans le firmware et respectent ses bornes', () => {
  for (const pouces of [2, 2.5, 3, 3.5, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15]) {
    for (const style of Object.keys(T.STYLES)) {
      for (const qualite of ['bruyant', 'normal', 'rigide']) {
        for (const bidir of [true, false]) {
          const r = T.recommander({ ...base, pouces, style, qualite, bidir, capteurCourant: true, courantEsc: 60,
            speeder: { angle: 70, vitesse: 40, mix: true } });
          assert.deepEqual(T.verifier(r.reglages, DB), [], `${pouces}" ${style} ${qualite}`);
        }
      }
    }
  }
});

test('un 7" standard retombe sur la moyenne des préréglages 7"', () => {
  const r = T.recommander({ ...base, pouces: 7 });
  assert.equal(r.physique.facteur, 1);
  assert.ok(Math.abs(r.pids.roll.P - 54) <= 1, `P = ${r.pids.roll.P}`);
  assert.ok(Math.abs(r.pids.roll.I - 85) <= 1, `I = ${r.pids.roll.I}`);
  assert.ok(Math.abs(r.pids.roll.D - 49.6) <= 1, `D = ${r.pids.roll.D}`);
  assert.ok(Math.abs(r.pids.roll.F - 169.9) <= 2, `F = ${r.pids.roll.F}`);
});

test('les gains baissent quand la taille augmente (7" -> 10" -> 15")', () => {
  const p = [7, 10, 15].map(pouces => T.recommander({ ...base, pouces, kv: 900, masse: 1500 }).pids.roll.P);
  assert.ok(p[0] > p[1] && p[1] > p[2], p.join(' > '));
});

test('un drone plus lourd (moins puissant) reçoit des gains plus forts, borné à +20 %', () => {
  const leger = T.recommander({ ...base, pouces: 7, masse: 950 });
  const lourd = T.recommander({ ...base, pouces: 7, masse: 1400 });
  assert.ok(lourd.pids.roll.P > leger.pids.roll.P);
  assert.ok(lourd.physique.facteur <= 1.2);
});

test('au-delà de 10" : extrapolé, prudent et signalé', () => {
  const r = T.recommander({ ...base, pouces: 13, kv: 500, cellules: 8, masse: 4000 });
  assert.equal(r.physique.extrapole, true);
  assert.equal(r.physique.puissanceRelative, null);
  assert.ok(r.avertissements.some(a => /EXTRAPOL/.test(a)));
});

test('sans DShot bidirectionnel : ni filtre RPM ni ralenti dynamique, et un avertissement', () => {
  const r = T.recommander({ ...base, pouces: 7, bidir: false });
  const noms = r.reglages.map(x => x.nom);
  assert.ok(!noms.includes('dshot_bidir') && !noms.includes('dyn_idle_min_rpm') && !noms.includes('rpm_filter_min_hz'));
  assert.ok(r.avertissements.length > 0);
});

test('grandes hélices : le filtre RPM descend sous la fréquence du ralenti', () => {
  const r = T.recommander({ ...base, pouces: 10, kv: 925, masse: 1550 });
  const idle = Number(r.reglages.find(x => x.nom === 'dyn_idle_min_rpm').valeur) * 100 / 60;
  const minHz = Number(r.reglages.find(x => x.nom === 'rpm_filter_min_hz').valeur);
  assert.ok(minHz < idle, `${minHz} Hz < ${idle} Hz`);
});

test('DShot bidirectionnel : protections santé moteurs proposées', () => {
  const r = T.recommander({ ...base, pouces: 3, kv: 4600, cellules: 4, masse: 410 });
  const v = n => (r.reglages.find(x => x.nom === n) || {}).valeur;
  assert.equal(v('dshot_telemetry_fallback'), 'ON');
  assert.equal(v('motor_desync_recovery'), 'ON');
  assert.equal(v('dshot_edt'), 'ON');   // sans elle, pas de température ESC pour power_guard_esc_temp
  const sans = T.recommander({ ...base, pouces: 3, kv: 4600, cellules: 4, masse: 410, bidir: false });
  assert.ok(!sans.reglages.some(x => x.nom === 'motor_desync_recovery'));
});

test('style speeder : réglages de transition présents', () => {
  const r = T.recommander({ ...base, pouces: 3, kv: 2800, cellules: 4, masse: 300, style: 'speeder', speeder: { angle: 65, vitesse: 25 } });
  const v = n => r.reglages.find(x => x.nom === n).valeur;
  assert.equal(v('speeder_cruise_angle'), '65');
  assert.equal(v('speeder_transition_rate'), '25');
  assert.equal(v('speeder_fpv_mix'), 'OFF');
});

test('calcul des PID identique au firmware (cas connus vérifiés dans le SITL)', () => {
  // valeurs par défaut du firmware : curseurs à 100 (D et Dmax à 100 aussi ici)
  const d = T.pidsDepuisCurseurs({ master: 100, pi: 100, i: 100, d: 100, dmax: 100, ff: 100, pitchPi: 100, pitchD: 100 });
  assert.deepEqual(d.roll, { P: 45, I: 80, D: 30, F: 120, Dmax: 40 });
  assert.deepEqual(d.pitch, { P: 47, I: 84, D: 34, F: 125, Dmax: 46 });
  assert.deepEqual(d.yaw, { P: 45, I: 80, D: 0, F: 120, Dmax: 0 });
});

test('CLI : se termine par simplified_tuning apply puis save', () => {
  const cli = T.versCli(T.recommander({ ...base, pouces: 5 })).split('\n');
  assert.equal(cli[cli.length - 2], 'simplified_tuning apply');
  assert.equal(cli[cli.length - 1], 'save');
  assert.ok(cli.every(l => l.startsWith('#') || l.startsWith('set ') || l === 'simplified_tuning apply' || l === 'save'));
});

test('analyse : lit l\'en-tête des trois firmwares TRUEGLIDE, TRUENAV et TRUENAV_LIGHT', () => {
  for (const nom of ['TRUEGLIDE', 'TRUENAV', 'TRUENAV_LIGHT']) {
    const cfg = A.lire(`# ${nom} / STM32F405 (S405) 2026.6.2 Oct 12 2026 / 20:00:00 (d53eca0) MSP API: 1.48`);
    assert.equal(cfg.mcu, 'STM32F405', nom);
    assert.equal(cfg.version, '2026.6.2', nom);
  }
});

test('analyse : lit un diff all et repère les problèmes', () => {
  const diff = [
    '# version',
    '# Betaflight / STM32F405 (S405) 2025.12.2 Jan  1 2026 / 00:00:00 (abcdef) MSP API: 1.47',
    'board_name SPEEDYBEEF405V4',
    'feature GPS',
    'aux 0 0 0 1700 2100 0 0',
    'set motor_pwm_protocol = DSHOT300',
    'set failsafe_procedure = DROP',
    'profile 0',
    'set p_roll = 50'
  ].join('\n');
  const cfg = A.lire(diff);
  assert.equal(cfg.carte, 'SPEEDYBEEF405V4');
  assert.equal(cfg.version, '2025.12.2');
  assert.equal(cfg.set.p_roll, '50');
  assert.equal(cfg.aux.length, 1);
  const c = A.controler(cfg, DB, { pouces: 7 }).map(x => x.texte).join('\n');
  assert.match(c, /2025\.12\.2/);           // version différente
  assert.match(c, /dshot_bidir/);           // bidir absent = OFF par défaut sur une vraie carte
  assert.match(c, /GPS-RESCUE/);
  assert.match(c, /power_guard/);
  const e = A.ecarts(cfg, DB, [{ nom: 'motor_pwm_protocol', valeur: 'DSHOT600', pourquoi: '' }, { nom: 'p_roll', valeur: '50', pourquoi: '' }]);
  assert.deepEqual(e.map(x => x.nom), ['motor_pwm_protocol']);
});

test('navigation : commandes waypoint au format exact du firmware', () => {
  const m = N.genererMission({ altitudeSolAmsl: 152.4, points: [
    { lat: 46.2044, lon: 6.1432, hauteur: 30, vitesse: 5, type: 'FLYOVER', duree: 0 },
    { lat: 46.2050, lon: 6.1440, hauteur: 40, vitesse: 8, type: 'HOLD', duree: 12.5, motif: 'ORBIT' },
    { lat: 46.2044, lon: 6.1432, hauteur: 0, vitesse: 3, type: 'LAND', duree: 0 }
  ] });
  assert.deepEqual(m.erreurs, []);
  assert.deepEqual(m.lignes, [
    'waypoint clear',
    'waypoint insert 0 46.2044000 6.1432000 18240 500 FLYOVER 0 NONE',
    'waypoint insert 1 46.2050000 6.1440000 19240 800 HOLD 125 ORBIT',
    'waypoint insert 2 46.2044000 6.1432000 15240 300 LAND 0 NONE'
  ]);
  // 2 × 90,8 m : Δlat 0,0006° = 66,7 m, Δlon 0,0008° × cos 46,2° = 61,6 m
  assert.ok(m.distanceTotaleM >= 181 && m.distanceTotaleM <= 182, String(m.distanceTotaleM));
});

test('navigation : refuse une mission sans altitude du terrain ou trop longue', () => {
  assert.ok(N.genererMission({ points: [{ lat: 1, lon: 1, hauteur: 10, vitesse: 1, type: 'FLYOVER' }] }).erreurs.length > 0);
  const trop = Array.from({ length: 31 }, () => ({ lat: 1, lon: 1, hauteur: 10, vitesse: 1, type: 'FLYOVER' }));
  assert.ok(N.genererMission({ altitudeSolAmsl: 0, points: trop }).erreurs.some(e => /30/.test(e)));
});

test('navigation : réglages dans les bornes du firmware', () => {
  const s = N.genererReglages({ vitesseMax: 12, angleMax: 45, rayonArrivee: 4, retourAlt: 50, vitesseRetour: 10,
    satellitesMin: 10, failsafeGps: true, barriereM: 800, actionBarriere: 'RTH', perteRadio: 'CONTINUE' });
  assert.deepEqual(T.verifier(s, DB), []);
});

test('distance GPS : 1° de latitude ≈ 111,2 km', () => {
  const d = N.distance({ lat: 0, lon: 0 }, { lat: 1, lon: 0 });
  assert.ok(Math.abs(d - 111195) < 10, String(d));
});

test('compatibilité : tous les types d\'ESC sur toutes les cartes donnent des réglages valides', () => {
  const noms = Object.keys(CARTES);
  for (const esc of Object.keys(T.ESC)) {
    for (const nom of noms) {
      for (const serieBranchee of [false, true]) {
        const r = T.recommander({ ...base, pouces: 5, esc, carte: CARTES[nom], serieBranchee, courantEsc: 40 });
        assert.deepEqual(T.verifier(r.reglages, DB), [], `${esc} / ${nom}`);
      }
    }
  }
});

test('F405 / F411 / G474 avec DShot bidirectionnel : DShot300 et 4 kHz (règle de Betaflight)', () => {
  for (const nom of ['SPEEDYBEEF405MINI', 'MATEKF411', 'NEUTRONRCG4AIO']) {
    const r = T.recommander({ ...base, pouces: 5, esc: 'bluejay', carte: CARTES[nom] });
    assert.equal(r.protocole.protocole, 'DSHOT300', nom);
    assert.ok(r.protocole.boucle <= 4000, nom);
  }
  for (const nom of ['MATEKH743', 'SPEEDYBEEF7V3', 'JHEF435PRO']) {
    assert.equal(T.recommander({ ...base, pouces: 5, esc: 'am32', carte: CARTES[nom] }).protocole.protocole, 'DSHOT600', nom);
  }
});

test('ESC sans DShot bidirectionnel : pas de réglage qui en dépend', () => {
  for (const esc of ['blheli_s', 'blheli', 'pwm', 'kiss']) {
    const noms = T.recommander({ ...base, pouces: 5, esc }).reglages.map(x => x.nom);
    for (const n of ['dshot_bidir', 'dyn_idle_min_rpm', 'dshot_telemetry_fallback', 'dshot_edt']) assert.ok(!noms.includes(n), `${esc} ${n}`);
  }
  assert.equal(T.recommander({ ...base, pouces: 5, esc: 'blheli' }).protocole.protocole, 'ONESHOT125');
  assert.equal(T.recommander({ ...base, pouces: 5, esc: 'pwm' }).protocole.protocole, 'PWM');
});

test('télémétrie série (KISS, BLHeli_32, AM32) : capteur ESC, température et moteur calé', () => {
  const r = T.recommander({ ...base, pouces: 5, esc: 'kiss', serieBranchee: true, capteurCourant: false, courantEsc: 30 });
  const v = n => (r.reglages.find(x => x.nom === n) || {}).valeur;
  assert.deepEqual(r.commandes, ['feature ESC_SENSOR']);
  assert.equal(v('current_meter'), 'ESC');
  assert.equal(v('power_guard_esc_temp'), '100');
  assert.equal(v('motor_desync_recovery'), 'ON');
  assert.ok(T.versCli(r).includes('feature ESC_SENSOR'));
  // sans le fil : rien de tout ça
  const sans = T.recommander({ ...base, pouces: 5, esc: 'kiss', serieBranchee: false });
  assert.ok(!sans.reglages.some(x => x.nom === 'motor_desync_recovery'));
});

test('base des cartes : 641 cartes, gyroscope reconnu sur toutes les cartes de vol', () => {
  assert.equal(Object.keys(CARTES).length, 641);
  const sansGyro = Object.entries(CARTES).filter(([n, c]) => !c.g.length && !/^(NUCLEO|SITL|PICO|STM32F411DISCO|STM32N657DK)/.test(n));
  assert.deepEqual(sansGyro.map(([n]) => n), []);
  assert.equal(T.frequenceGyro(['BMI270']), 3200);
  assert.equal(T.frequenceGyro(['ICM42688P']), 8000);
});

test('analyse : DShot600 + bidirectionnel sur F405 expliqué', () => {
  const cfg = A.lire('board_name SPEEDYBEEF405MINI\nset motor_pwm_protocol = DSHOT600\nset dshot_bidir = ON');
  const c = A.controler(cfg, DB, { pouces: 3 }, CARTES).map(x => x.texte).join('\n');
  assert.match(c, /remplace lui-même par DShot300/);
});

test('conversion d\'un diff Betaflight 4.4 : renommages, inversion du D, suppressions', () => {
  const d = ['# Betaflight / STM32F405 (S405) 4.4.2 May 31 2023 / 22:53:28 (23d066d) MSP API: 1.45',
    'board_name SPEEDYBEEF405MINI', 'feature -AIRMODE', 'aux 0 0 0 1800 2100 0 0',
    'set dshot_idle_value = 450', 'set gyro_1_sensor_align = CW90', 'set abs_control_gain = 10',
    'set gps_rescue_throttle_hover = 1350', 'profile 0', 'set d_roll = 45', 'set d_min_roll = 32',
    'set level_limit = 85', 'set simplified_dmax_gain = 0', 'save'].join('\n');
  const r = A.migrer(d, DB);
  assert.equal(r.inversionD, true);
  assert.deepEqual(r.lignes, ['board_name SPEEDYBEEF405MINI', 'feature -AIRMODE', 'aux 0 0 0 1800 2100 0 0',
    'set motor_idle = 450', 'set ap_hover_throttle = 1350', 'profile 0', 'set d_max_roll = 45', 'set d_roll = 32',
    'set angle_limit = 80']);
  assert.deepEqual(r.retires.map(x => x.nom).sort(), ['abs_control_gain', 'gyro_1_sensor_align', 'simplified_dmax_gain']);
  assert.deepEqual(r.invalides, []);
  // toutes les lignes « set » converties sont valides pour TrueGlide
  const sets = r.lignes.filter(l => l.startsWith('set ')).map(l => { const m = l.match(/^set (\S+) = (.*)$/); return { nom: m[1], valeur: m[2] }; });
  assert.deepEqual(T.verifier(sets, DB), []);
});

test('conversion : un diff 2025.12 garde le sens du D, un diff 2026.6 est inchangé', () => {
  const v2025 = A.migrer('# Betaflight / STM32F405 (S405) 2025.12.2 Feb 23 2026\nset d_roll = 30\nset d_max_roll = 40', DB);
  assert.equal(v2025.inversionD, false);
  assert.deepEqual(v2025.lignes, ['set d_roll = 30', 'set d_max_roll = 40']);
  const v2026 = A.migrer('# Betaflight / STM32F405 (S405) 2026.6.2\nset p_roll = 50', DB);
  assert.deepEqual([v2026.traduits.length, v2026.retires.length, v2026.lignes], [0, 0, ['set p_roll = 50']]);
});

test('moteurs à nombre de pôles différent : motor_poles réglé, rien si 14', () => {
  const r = T.recommander({ ...base, pouces: 5, esc: 'bluejay', poles: 24 });
  assert.equal(r.reglages.find(x => x.nom === 'motor_poles').valeur, '24');
  // 1350 KV × 6 × 4,2 V × 24 / 2 = 408 240 eRPM à vide
  assert.ok(r.notes.some(n => n.includes('408 000 eRPM')));
  assert.deepEqual(T.verifier(r.reglages, DB), []);
  assert.ok(!T.recommander({ ...base, pouces: 5, esc: 'bluejay' }).reglages.some(x => x.nom === 'motor_poles'));
});

test('diff all : PID réglés dans un profil qui ne vole pas', () => {
  const diff = ['# Betaflight / STM32F405 (S405) 4.4.2 Jan  1 2023 / 00:00:00 (23d066d) MSP API: 1.45', 'board_name SPEEDYBEEF405MINI',
    'profile 0', 'set p_roll = 55', 'set d_roll = 45', 'profile 1', '# restore original profile selection', 'profile 1',
    'rateprofile 0', 'set roll_rc_rate = 115', '# restore original rateprofile selection', 'rateprofile 0'].join('\n');
  const cfg = A.lire(diff);
  assert.deepEqual([cfg.profil, cfg.profilRate], [1, 0]);
  assert.equal(cfg.profilsRate[0].roll_rc_rate, '115');
  assert.ok(!('roll_rc_rate' in cfg.profilsPid[1]));          // les rates ne se rangent plus dans un profil PID
  const alertes = A.controler(cfg, DB, {}).filter(x => x.niveau === 'alerte').map(x => x.texte);
  assert.equal(alertes.length, 1);
  assert.match(alertes[0], /profil PID actif est le 1.*profil 0/);
  // profil actif réglé : aucune alerte
  assert.equal(A.controler(A.lire(diff.replace('selection\nprofile 1', 'selection\nprofile 0')), DB, {}).filter(x => x.niveau === 'alerte').length, 0);
});

test('textes en anglais : plus de français, mêmes valeurs qu\'en français', () => {
  const FRANCAIS = /[éèàçÉÈÀÇ«»]| (le|la|les|du|des|est) /i;
  const entree = { ...base, pouces: 5, esc: 'blheli_s', poles: 13, capteurCourant: true, courantEsc: 40 };
  const diff = ['# Betaflight / STM32F405 (S405) 4.4.2 May 31 2023 / 22:53:28 (23d066d) MSP API: 1.45',
    'board_name SPEEDYBEEF405MINI', 'feature GPS', 'set dshot_idle_value = 450', 'set abs_control_gain = 10',
    'set level_limit = 85', 'set motor_pwm_protocol = MULTISHOT', 'set failsafe_procedure = DROP', 'set motor_poles = 12',
    'profile 0', 'set p_roll = 55', 'set d_min_roll = 32', 'profile 1', 'rateprofile 0', 'set roll_rc_rate = 115', 'rateprofile 1'].join('\n');
  const fr = T.recommander(entree);
  let en, textes;
  try {
    T.langue('en'); A.langue('en'); N.langue('en');
    en = T.recommander(entree);
    const en5 = T.recommander({ ...base, pouces: 5 });
    const en13 = T.recommander({ ...base, pouces: 13, kv: 500, cellules: 8, masse: 4000, esc: 'kiss', style: 'speeder' });
    const mig = A.migrer(diff, DB);
    const ctrl = A.controler(A.lire(diff), DB, { pouces: 7 }, CARTES).concat(
      A.controler(A.lire('board_name SPEEDYBEEF405MINI\nset motor_pwm_protocol = DSHOT600\nset dshot_bidir = ON'), DB, { pouces: 7 }, CARTES));
    const m = N.genererMission({ altitudeSolAmsl: 100, points: [{ lat: 46.2, lon: 6.1, hauteur: 2, vitesse: 5, type: 'FLYOVER' },
      { lat: 46.3, lon: 6.1, hauteur: 30, vitesse: 5, type: 'HOLD', duree: 5 }] });
    const reg = N.genererReglages({ vitesseMax: 12, angleMax: 45, rayonArrivee: 4, retourAlt: 50, vitesseRetour: 10,
      satellitesMin: 10, failsafeGps: true, barriereM: 800, actionBarriere: 'RTH', perteRadio: 'CONTINUE' });
    textes = [en, en5, en13].flatMap(r => r.reglages.map(x => x.pourquoi).concat(r.avertissements, r.notes, [r.protocole.pourquoi]))
      .concat(ctrl.map(x => x.texte), mig.traduits.map(x => x.note), mig.retires.map(x => x.raison),
        m.avertissements, reg.map(x => x.pourquoi), N.versCli(m, reg).split('\n').filter(l => l[0] === '#'),
        Object.keys(T.STYLES).map(k => T.STYLES[k].nom), Object.keys(T.ESC).map(k => T.ESC[k].nom), N.TYPES.map(t => N.NOMS_TYPES[t]));
    assert.ok(ctrl.length > 5 && mig.traduits.length > 0 && m.avertissements.length > 0);
  } finally {
    T.langue('fr'); A.langue('fr'); N.langue('fr');
  }
  for (const t of textes) assert.ok(!FRANCAIS.test(' ' + t + ' '), t);
  assert.deepEqual(en.reglages.map(x => [x.nom, x.valeur]), fr.reglages.map(x => [x.nom, x.valeur]));
  assert.deepEqual([en.curseurs, en.pids, en.physique, en.protocole.protocole], [fr.curseurs, fr.pids, fr.physique, fr.protocole.protocole]);
  assert.equal(T.STYLES.cinema.nom, 'Cinématique (images fluides)');   // retour au français
});

test('Châssis : poussée selon le nombre de moteurs porteurs, conseils et sorties de la carte', () => {
  const base = { pouces: 7, kv: 1300, cellules: 6, masse: 1000, style: 'freestyle', esc: 'bluejay' };
  const q = T.rapportPoussee(7, 1300, 6, 1000, 'quadx');
  assert.equal(T.rapportPoussee(7, 1300, 6, 1000), q);                       // défaut : quad
  assert.ok(Math.abs(T.rapportPoussee(7, 1300, 6, 1000, 'hexa') / q - 1.5) < 1e-9);
  assert.ok(Math.abs(T.rapportPoussee(7, 1300, 6, 1000, 'x8') / q - 1.6) < 1e-9);   // 8 × 0,8 / 4
  assert.equal(T.rapportPoussee(7, 1300, 6, 1000, 'quadx_pusher'), q);         // moteurs à l'envers : comme un quad X
  const quad = T.recommander(base);
  const x8 = T.recommander(Object.assign({}, base, { chassis: 'x8', carte: { m: 4 } }));
  assert.ok(x8.notes.some(n => n.includes('OCTOX8')));
  assert.ok(x8.avertissements.some(a => a.includes('il en faut 8')));
  assert.ok(x8.physique.facteur <= quad.physique.facteur);                   // plus de poussée : gains pas plus hauts
  // Quad X pusher : 4 moteurs à l'envers, mixeur Quad X, conseil sur le sens de rotation vu de dessus
  const pusher = T.recommander(Object.assign({}, base, { chassis: 'quadx_pusher', carte: { m: 4 } }));
  assert.ok(!pusher.avertissements.some(a => a.includes('il en faut')));
  assert.ok(pusher.notes.some(n => n.includes('VU DE DESSUS')));
  assert.ok(!pusher.reglages.some(r => r.nom.startsWith('pusher') || r.nom === 'speeder_pusher_angle'));
});

test('limite de courant : un ESC par sortie moteur (hexa, X8 compris)', () => {
  const v = (r, n) => (r.reglages.find(x => x.nom === n) || {}).valeur;
  const opts = { ...base, pouces: 7, capteurCourant: true, courantEsc: 55 };
  assert.equal(v(T.recommander({ ...opts, chassis: 'quadx' }), 'power_guard_current'), '176');
  assert.equal(v(T.recommander({ ...opts, chassis: 'quadx_pusher' }), 'power_guard_current'), '176');
  assert.equal(v(T.recommander({ ...opts, chassis: 'x8' }), 'power_guard_current'), '352');
  // au-delà du maximum du firmware : rien n'est écrit, un avertissement l'explique
  const trop = T.recommander({ ...opts, chassis: 'x8', courantEsc: 200 });
  assert.equal(v(trop, 'power_guard_current'), undefined);
  assert.ok(trop.avertissements.some(a => /1000 A/.test(a)));
});

test('speeder sans angle choisi : 20° pour les premiers essais', () => {
  const r = T.recommander({ ...base, pouces: 5, kv: 1900, masse: 700, style: 'speeder' });
  assert.equal(r.reglages.find(x => x.nom === 'speeder_cruise_angle').valeur, '20');
});

test('sans filtre RPM, filtrage renforcé', () => {
  const v = (r, n) => Number(r.reglages.find(x => x.nom === n).valeur);
  const avec = T.recommander({ ...base, pouces: 3, kv: 4600, cellules: 4, masse: 410, qualite: 'rigide' });
  const sans = T.recommander({ ...base, pouces: 3, kv: 4600, cellules: 4, masse: 410, qualite: 'rigide', bidir: false });
  assert.equal(v(avec, 'simplified_gyro_filter_multiplier'), 100);
  assert.equal(v(sans, 'simplified_gyro_filter_multiplier'), 70);
  assert.equal(v(sans, 'simplified_dterm_filter_multiplier'), 100);
});

test('ralenti dynamique : 27 en 7", 24 en 10", 20 au plus bas au-delà', () => {
  const v = r => Number(r.reglages.find(x => x.nom === 'dyn_idle_min_rpm').valeur);
  assert.equal(v(T.recommander({ ...base, pouces: 7 })), 27);
  assert.equal(v(T.recommander({ ...base, pouces: 10, kv: 925, masse: 1550 })), 24);
  const v12 = v(T.recommander({ ...base, pouces: 12, kv: 700, masse: 2500 }));
  assert.ok(v12 >= 20 && v12 <= 24, `12" : ${v12}`);
});

test('Tiny Whoop : point d\'appui 1,2" (UAV Tech Whoop, AOS 65mm), réglages dans les bornes', () => {
  const whoop = { pouces: 1.2, kv: 23000, cellules: 1, masse: 25, style: 'freestyle', qualite: 'normal', pwmEsc: 48, esc: 'bluejay' };
  const r = T.recommander(whoop);
  assert.deepEqual(T.verifier(r.reglages, DB), []);
  assert.equal(r.physique.facteur, 1);                       // le drone de référence lui-même
  assert.ok(Math.abs(r.pids.roll.P - 73.5) <= 1, `P = ${r.pids.roll.P}`);
  const v = n => (r.reglages.find(x => x.nom === n) || {}).valeur;
  assert.equal(v('dyn_idle_min_rpm'), '100');
  assert.equal(v('pidsum_limit'), '1000');
  assert.equal(v('vbat_sag_compensation'), '100');
  assert.ok(r.notes.some(n => n.includes('12 aimants')));    // moteurs de whoop souvent à 12 pôles
  // 75 mm 2S : entre le whoop et le 3,5", toujours valide
  const r75 = T.recommander({ ...whoop, pouces: 1.6, kv: 13500, cellules: 2, masse: 35 });
  assert.deepEqual(T.verifier(r75.reglages, DB), []);
  assert.throws(() => T.recommander({ ...whoop, pouces: 1.1 }));
});

test('la base connaît tous les réglages du firmware, textes et tableaux compris', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const src = path.join(__dirname, '..', '..', '..', 'src', 'main');
  const settings = fs.readFileSync(path.join(src, 'cli', 'settings.c'), 'utf8');
  const noms = Object.fromEntries([...fs.readFileSync(path.join(src, 'fc', 'parameter_names.h'), 'utf8')
    .matchAll(/#define (PARAM_NAME_\w+)\s+"([^"]+)"/g)].map(m => [m[1], m[2]]));
  const manquants = [...settings.matchAll(/^\s*\{\s*(PARAM_NAME_\w+|"[a-z0-9_]+")\s*,\s*VAR_/gm)]
    .map(m => noms[m[1]] || m[1].replace(/"/g, '')).filter(n => !(n in DB));
  assert.deepEqual(manquants, []);
});

test('la conversion garde les noms, l\'étalonnage et les réglages radio', () => {
  const diff = '# Betaflight / STM32F405 (S405) 2025.12.2\nset acc_calibration = 0,9,12,1\nset craft_name = Drone1\n' +
    'set pilot_name = PILOTE1\nset expresslrs_uid = 1,2,3,4,5,6\nprofile 0\nset profile_name = LAUNCH';
  const r = A.migrer(diff, DB);
  assert.deepEqual(r.retires, []);
  for (const l of ['set acc_calibration = 0,9,12,1', 'set craft_name = Drone1', 'set pilot_name = PILOTE1',
    'set expresslrs_uid = 1,2,3,4,5,6', 'set profile_name = LAUNCH']) assert.ok(r.lignes.includes(l), l);
});

const P = require('../js/ports.js');

test('ports : état lu sur la carte et le diff, aucune commande sans changement', () => {
  const c = CARTES.SPEEDYBEEF405MINI;
  assert.deepEqual(c.p, { UART1: 'TR', UART2: 'TR', UART3: 'TR', UART4: 'TR', UART5: 'TR', UART6: 'TR' });
  assert.deepEqual(c.d, { UART2: 64, UART4: 1 });          // SERIALRX_UART et MSP_UART de la carte
  const diff = 'board_name SPEEDYBEEF405MINI\nserial UART1 131073 115200 57600 0 115200';
  const ini = P.etatInitial(c, diff);
  assert.equal(ini.UART1.id, 'vtx_hd');
  assert.equal(ini.UART2.id, 'rx_crsf');                    // CRSF par défaut (src/main/pg/rx.c)
  assert.equal(ini.UART4.id, 'msp');
  assert.deepEqual(P.generer(c, {}, ini, {}).commandes, []);
});

test('ports : commandes serial et réglages des composants ajoutés', () => {
  const c = CARTES.SPEEDYBEEF405MINI;
  const r = P.generer(c, { UART3: 'gps', UART5: 'esc_tlm', UART2: 'rx_ghst' }, P.etatInitial(c, ''), {});
  assert.deepEqual(r.alertes, []);
  for (const l of ['serial UART3 2 115200 57600 0 115200', 'serial UART5 1024 115200 57600 0 115200', 'feature GPS',
    'set gps_provider = UBLOX', 'feature ESC_SENSOR', 'set serialrx_provider = GHST']) assert.ok(r.commandes.includes(l), l);
  assert.ok(!r.commandes.some(l => l.startsWith('serial UART2')));   // même fonction (récepteur), autre protocole
  assert.ok(P.versCli(r).endsWith('\nsave'));
});

test('ports : contrôles (GPS absent, broche manquante, deux récepteurs, ancienne numérotation)', () => {
  const f411 = Object.values(CARTES).find(c => c.mcu === 'STM32F411' && c.p && c.p.UART1);
  assert.ok(P.generer(f411, { UART1: 'gps' }, P.etatInitial(f411, ''), {}).alertes.some(a => /n'a pas le GPS/.test(a)));
  assert.deepEqual(P.generer(f411, { UART1: 'gps' }, P.etatInitial(f411, ''), { modele: 'TRUENAV' }).alertes, []);
  const c = CARTES.SPEEDYBEEF405MINI;
  assert.ok(P.generer(c, { UART3: 'rx_crsf' }, P.etatInitial(c, ''), {}).alertes.some(a => /Plusieurs ports/.test(a)));
  const seulRx = { mcu: 'STM32H743', p: { UART1: 'R' } };
  assert.ok(P.generer(seulRx, { UART1: 'vtx_sa' }, P.etatInitial(seulRx, ''), {}).alertes.some(a => /pas de broche TX/.test(a)));
  assert.equal(P.lireSerial('serial 0 64 115200 57600 0 115200').ports.UART1.masque, 64);
  assert.equal(P.depuisMasque(5, 'CRSF'), 'autre:5');       // fonctions inconnues gardées telles quelles
});

test('broches : lignes resource lues, port libéré, broche donnée à un moteur, partage d\'usine non signalé', () => {
  const c = CARTES.SPEEDYBEEF405MINI;
  assert.equal(c.b.A09, 'SERIAL_TX 1');
  assert.equal(c.b.B06, 'MOTOR 1');
  // sans ligne resource : la carte telle quelle, rien ne change
  assert.equal(P.carteLue(c, 'serial UART1 64 115200 57600 0 115200'), c);
  assert.deepEqual(P.lireResources('resource SERIAL_TX 3 NONE\nresource MOTOR 5 C10\nresource LED_STRIP 1 pa8\n# resource x'),
    { 'SERIAL_TX 3': null, 'MOTOR 5': 'C10', 'LED_STRIP 1': 'A08' });
  // dump all : toutes les broches d'usine relues, aucune alerte (A03 est partagée PPM / UART2 RX en usine)
  const dump = Object.entries(c.b).flatMap(([b, noms]) => noms.split('|').map(n => `resource ${n} ${b}`)).join('\n');
  const u = P.carteLue(c, dump);
  assert.deepEqual(u.p, c.p);
  assert.deepEqual(u.conflits, []);
  // UART3 TX donnée au moteur 5 (C10) : le port garde ses broches mais la broche TX est partagée
  const m = P.carteLue(c, 'resource MOTOR 5 C10');
  assert.deepEqual(m.conflits, [{ port: 'UART3', lettre: 'T', broche: 'C10', autres: ['MOTOR 5'] }]);
  const rx = P.generer(m, { UART3: 'rx_crsf', UART2: 'aucun' }, P.etatInitial(m, ''), {});
  assert.ok(rx.alertes.some(a => /UART3 : la broche TX \(C10\) sert aussi à MOTOR 5/.test(a)), rx.alertes.join(' / '));
  // SBUS n'utilise que le RX : le partage du TX n'est pas une alerte
  assert.ok(!P.generer(m, { UART3: 'rx_sbus', UART2: 'aucun' }, P.etatInitial(m, ''), {}).alertes.some(a => /sert aussi/.test(a)));
  // port non utilisé : pas d'alerte
  assert.ok(!P.generer(m, {}, P.etatInitial(m, ''), {}).alertes.some(a => /sert aussi/.test(a)));
  // broche libérée (NONE) : le port n'a plus de TX
  const l = P.carteLue(c, 'resource SERIAL_TX 1 NONE');
  assert.equal(l.p.UART1, 'R');
  assert.ok(P.generer(l, { UART1: 'vtx_hd' }, P.etatInitial(l, ''), {}).alertes.some(a => /UART1 n'a pas de broche TX/.test(a)));
  // port ajouté par resource, et port déplacé sur la broche d'un autre port
  const a = P.carteLue(c, 'resource SERIAL_TX 6 A00');
  assert.deepEqual(a.conflits.map(k => k.port).sort(), ['UART4', 'UART6']);
  const n = P.carteLue({ mcu: 'STM32H743', p: {}, b: {} }, 'resource SERIAL_TX 7 E08\nresource SERIAL_RX 7 E07');
  assert.deepEqual(n.p, { UART7: 'TR' });
});

test('chaque carte : broches d\'usine au format du CLI et cohérentes avec ses ports', () => {
  for (const [nom, c] of Object.entries(CARTES)) {
    for (const [b, noms] of Object.entries(c.b || {})) {
      assert.match(b, /^[A-K]\d\d$/, nom);
      for (const n of noms.split('|')) assert.match(n, /^[A-Z0-9_]+ \d+$/, nom);
    }
    // un dump all des broches d'usine ne change ni les ports ni ne donne d'alerte
    if (!c.b) continue;
    const dump = Object.entries(c.b).flatMap(([b, noms]) => noms.split('|').map(n => `resource ${n} ${b}`)).join('\n');
    const u = P.carteLue(c, dump);
    assert.deepEqual(u.conflits, [], nom);
    assert.deepEqual(u.p, c.p || {}, nom);
  }
});

test('fichier drone : enregistré puis relu à l\'identique ; un diff all donne la carte', () => {
  const f = P.fichierDrone({ carte: 'SPEEDYBEEF405MINI', drone: { pouces: '5' }, ports: { UART3: 'gps' }, configuration: 'diff', date: 'x' });
  assert.deepEqual(P.ouvrir(f), { carte: 'SPEEDYBEEF405MINI', drone: { pouces: '5' }, ports: { UART3: 'gps' }, configuration: 'diff', messages: [] });
  const d = P.ouvrir('# Betaflight / STM32F405 (S405) 2025.12.2\nboard_name SPEEDYBEEF405MINI\nset motor_poles = 12');
  assert.equal(d.carte, 'SPEEDYBEEF405MINI');
  assert.equal(d.drone.poles, '12');
  assert.throws(() => P.ouvrir('{"format":"autre"}'));
  // sans ligne motor_poles, la carte garde la valeur d'usine (14), signalée
  const usine = P.ouvrir('# version\n# Betaflight / STM32F405 (S405) 2026.6.2\nboard_name SPEEDYBEEF405MINI');
  assert.equal(usine.drone.poles, '14');
  assert.ok(usine.messages.some(m => /valeur d'usine/.test(m.texte)));
  assert.equal(P.ouvrir('set gyro_lpf1_static_hz = 250').drone.poles, undefined);   // simple bout de texte : rien supposé
});

test('chaque carte décrite a des ports valides et ses fonctions par défaut sur un port existant', () => {
  for (const [nom, c] of Object.entries(CARTES)) {
    for (const [port, b] of Object.entries(c.p || {})) assert.match(port + ':' + b, /^(LP)?UART\d+:(TR|T|R)$/, nom);
    for (const port of Object.keys(c.d || {})) assert.ok(c.p && c.p[port], `${nom} : ${port} par défaut sans broche`);
  }
});

test('fichier du calculateur (talktrue-trueglide-studio) : champs repris, inconnus et hors limites signalés', () => {
  const ex = require('fs').readFileSync(require('path').join(__dirname, '..', 'exemples', 'calculateur_exemple.json'), 'utf8');
  const o = P.ouvrir(ex);
  assert.equal(o.carte, 'SPEEDYBEEF405MINI');
  assert.deepEqual(o.drone, { pouces: 5.1, kv: 1950, cellules: 6, masse: 650, poles: 14, chassis: 'quadx', esc: 'bluejay',
    courantEsc: 45, pwmEsc: '48', carte: 'SPEEDYBEEF405MINI', capteurCourant: true, pousseeCalc: 1450, courantCalc: 12.5 });
  assert.ok(o.messages.some(m => m.niveau === 'conseil' && /telemetrie_serie_esc/.test(m.texte)));   // null = inconnu
  assert.ok(o.messages.some(m => /supposées.*poles/.test(m.texte)));
  assert.ok(o.messages.some(m => m.niveau === 'note' && /1450 g/.test(m.texte)));
  const faux = P.ouvrir(JSON.stringify({ format: 'talktrue-trueglide-studio', version: 1, drone: { helice_pouces: 40, disposition: 'tri' } }));
  assert.deepEqual(faux.drone, {});
  assert.ok(faux.messages.some(m => m.niveau === 'alerte' && /helice_pouces = 40/.test(m.texte) && /disposition/.test(m.texte)));
  assert.throws(() => P.ouvrir(JSON.stringify({ format: 'talktrue-trueglide-studio', version: 2 })));
  assert.throws(() => P.ouvrir(JSON.stringify({ format: 'autre-format-drone', version: 1 })));   // format de fichier non pris en charge : refusé
});

test('réglage avec les données du calculateur : PID inchangés, gaz de stationnaire et contrôles', () => {
  const e = { pouces: 5.1, kv: 1950, cellules: 6, masse: 650, poles: 14, chassis: 'quadx', style: 'freestyle', esc: 'bluejay',
    courantEsc: 45, carte: CARTES.SPEEDYBEEF405MINI, capteurCourant: true };
  const est = T.recommander(e);
  const cal = T.recommander({ ...e, base: 'calcul', calcul: { pousseeG: 1450, courantStationnaireA: 12.5 } });
  assert.deepEqual(cal.pids, est.pids);                         // la correction des PID reste sur l'estimation
  assert.equal(cal.physique.rapportCalcule, 8.9);
  const h = cal.reglages.find(r => r.nom === 'ap_hover_throttle');
  assert.ok(h && Number(h.valeur) > 1200 && Number(h.valeur) < 1400, h && h.valeur);
  assert.deepEqual(T.verifier(cal.reglages, DB), []);
  assert.equal(est.reglages.find(r => r.nom === 'ap_hover_throttle'), undefined);   // estimation : rien de nouveau
  const faible = T.recommander({ ...e, base: 'calcul', calcul: { pousseeG: 150, courantStationnaireA: 120 } });
  assert.ok(faible.avertissements.some(a => /sous 2/.test(a)));
  assert.ok(faible.avertissements.some(a => /moitié du calibre/.test(a)));
  assert.ok(T.recommander({ ...e, base: 'calcul', calcul: {} }).avertissements.some(a => /pas de poussée calculée/.test(a)));
  // X8 : la perte coaxiale s'applique aussi à la poussée calculée
  const x8 = T.recommander({ ...e, chassis: 'x8', masse: 1300, base: 'calcul', calcul: { pousseeG: 1450 } });
  assert.equal(x8.physique.rapportCalcule, Math.round(8 * 0.8 * 1450 / 1300 * 10) / 10);
});

// ---- carte en USB (Web Serial) : faux port qui imite le CLI du firmware ----
const U = require('../js/usb.js');
function fauxPort(reponses) {
  const recu = [];
  let pousser = null, ferme = false;
  const sortie = [];
  function emettre(t) { sortie.push(new TextEncoder().encode(t)); if (pousser) { const p = pousser; pousser = null; p(); } }
  let ligne = '', cli = false;
  return {
    recu,
    async open() {},
    async close() { ferme = true; if (pousser) pousser(); },
    readable: { getReader: () => ({
      async read() {
        while (!sortie.length) { if (ferme) return { done: true }; await new Promise(r => { pousser = r; }); }
        return { value: sortie.shift(), done: false };
      },
      async cancel() { ferme = true; if (pousser) pousser(); },
      releaseLock() {}
    }) },
    writable: { getWriter: () => ({
      async write(octets) {
        for (const ch of new TextDecoder().decode(octets)) {
          if (!cli && ch === '#') { cli = true; emettre('\r\nEntering CLI Mode, type \'exit\' to reboot, or \'help\'\r\n\r\n# '); continue; }
          if (ch === '\n') continue;
          if (ch !== '\r') { ligne += ch; emettre(ch); continue; }
          const c = ligne.trim(); ligne = ''; recu.push(c);
          if (c === 'exit' || c === 'save') { emettre('\r\n# ' + (c === 'save' ? 'saving' : 'leaving CLI mode, unsaved changes lost') + '\r\n'); ferme = true; continue; }
          emettre('\r\n' + (c ? (reponses(c) || '') : '') + '\r\n# ');
        }
      },
      releaseLock() {}
    }) }
  };
}
const DIFF = '# version\r\n# Betaflight / STM32F405 (S405) 2026.6.2\r\n\r\n# master\r\nboard_name SPEEDYBEEF405MINI\r\nresource MOTOR 5 C10\r\nset motor_poles = 14';

test('USB : lecture du diff all, la carte redémarre sans enregistrer', async () => {
  const port = fauxPort(c => c === 'diff all' ? DIFF : '');
  const texte = await U.lireConfiguration(null, port);
  assert.match(texte, /^# version\n/);
  assert.match(texte, /set motor_poles = 14$/);
  assert.ok(!/diff all/.test(texte));
  assert.deepEqual(port.recu, ['', 'diff all', 'exit']);
  const o = P.ouvrir(texte);
  assert.equal(o.carte, 'SPEEDYBEEF405MINI');
  assert.equal(o.drone.poles, '14');
});

test('USB : envoi des commandes puis save ; à la première erreur, exit sans save', async () => {
  const ok = fauxPort(c => c.startsWith('set ') ? c.slice(4).replace(' = ', ' set to ') : '');
  const r = await U.envoyerCommandes(null, '# TrueGlide Studio\nserial UART3 64 115200 57600 0 115200\nset motor_poles = 14\n\nsave', ok);
  assert.deepEqual(r, { envoyees: 2, total: 2, erreur: null });
  assert.deepEqual(ok.recu, ['', 'serial UART3 64 115200 57600 0 115200', 'set motor_poles = 14', 'save']);
  const ko = fauxPort(c => c === 'set inconnu = 1' ? '###ERROR IN set: INVALID NAME###' : '');
  const r2 = await U.envoyerCommandes(null, 'set motor_poles = 14\nset inconnu = 1\nset gyro_lpf1_static_hz = 250\nsave', ko);
  assert.equal(r2.envoyees, 1);
  assert.equal(r2.erreur.ligne, 'set inconnu = 1');
  assert.deepEqual(ko.recu, ['', 'set motor_poles = 14', 'set inconnu = 1', 'exit']);   // jamais de save
  assert.deepEqual(U.aEnvoyer('defaults\n# x\nsave\nexit\nset a = 1'), ['set a = 1']);    // jamais d'effacement
  await assert.rejects(U.envoyerCommandes(null, '# rien\nsave', fauxPort(() => '')), /Aucune commande/);
});

test('USB : pas de bouton dans TrueGlide Configurator (Studio dans un cadre) ni sans Web Serial', () => {
  const w = {}; w.parent = w;
  assert.equal(U.disponible({ serial: {} }, w), true);
  assert.equal(U.disponible({ serial: {} }, { parent: {} }), false);
  assert.equal(U.disponible({}, w), false);
});

test('analyse : la valeur actuelle d\'un réglage de profil vient du profil actif, pas du dernier profil listé', () => {
  const diff = [
    '# TrueGlide / STM32F405 (S405) 2026.6.2 Oct 12 2026 / 20:00:00 (d53eca0) MSP API: 1.48',
    'profile 1', '# profile 1',
    'profile 3', '# profile 3', 'set simplified_pi_gain = 130',
    '# restore original profile selection', 'profile 1',
    'rateprofile 0', 'set roll_srate = 70', 'rateprofile 2', 'set roll_srate = 50',
    '# restore original rateprofile selection', 'rateprofile 2'].join('\n');
  const cfg = A.lire(diff);
  const db = { simplified_pi_gain: { default: '100' }, roll_srate: { default: '70' } };
  assert.equal(A.valeur(cfg, 'simplified_pi_gain', db), '100');  // profil actif 1 : valeur par défaut
  assert.equal(A.valeur(cfg, 'roll_srate', db), '50');            // rates actifs 2
  assert.deepEqual(A.ecarts(cfg, db, [{ nom: 'simplified_pi_gain', valeur: '130', pourquoi: '' }]).map(e => e.actuel), ['100']);
});

test('iterm_relax_cutoff : explication propre à la taille du drone (3" pris pour un gros drone le 02/11)', () => {
  const pourquoi = pouces => T.recommander({ ...base, pouces, kv: 4000, cellules: 4, masse: 383 })
    .reglages.find(x => x.nom === 'iterm_relax_cutoff');
  const petit = pourquoi(3.1);
  assert.equal(String(petit.valeur), '10');
  assert.doesNotMatch(petit.pourquoi, /Gros|7"/);
  assert.match(petit.pourquoi, /4"/);
  assert.match(pourquoi(5).pourquoi, /origine de Betaflight/);
  assert.match(pourquoi(7).pourquoi, /5,5 à 8"/);
  assert.match(pourquoi(10).pourquoi, /Plus de 8"/);
});

test('chaque réglage proposé a son explication (vu à l\'essai du 02/11 : 4 lignes vides)', () => {
  for (const pouces of [1.6, 3.1, 5, 7, 10]) {
    for (const style of Object.keys(T.STYLES)) {
      const r = T.recommander({ ...base, pouces, style, kv: 4000, cellules: 4, masse: 383 });
      for (const x of r.reglages) assert.ok(String(x.pourquoi || '').trim(), `${pouces}" ${style} : ${x.nom} sans explication`);
    }
  }
});

test('diff all : KV des moteurs repris seulement s\'il est réglé sur la carte (motor_kv)', () => {
  const P = require('../js/ports.js');
  const avec = P.ouvrir('# version\nboard_name SPEEDYBEEF405MINI\nset motor_kv = 4000\n');
  assert.equal(avec.drone.kv, '4000');
  assert.ok(avec.messages.some(m => /4000/.test(m.texte)));
  const sans = P.ouvrir('# version\nboard_name SPEEDYBEEF405MINI\n');
  assert.equal(sans.drone.kv, undefined);
});

test('références citées = celles du calcul (3,1" : 1,2" et 3,5", pas les 5") ; au-delà de 10" : tendance 7" -> 10"', () => {
  const r = T.recommander({ ...base, pouces: 3.1, kv: 4000, cellules: 4, masse: 383 });
  assert.ok(r.sources.includes('AOS 3.5 (Chris Rosser)'));
  assert.ok(!r.sources.some(s => /5"|AOS 5|7"/.test(s)), r.sources.join(', '));
  // juste au-delà de 10", les PID partent de la référence 10" (avant : de la 7"), avec la prudence de 15 % hors des
  // points d'appui
  const p10 = T.recommander({ ...base, pouces: 10, kv: 925, masse: 1550 }).pids.roll.P;
  const p101 = T.recommander({ ...base, pouces: 10.1, kv: 925, masse: 1550 }).pids.roll.P;
  assert.ok(Math.abs(p101 - 0.85 * p10) <= 1.5, `${p10} -> ${p101}`);
});
