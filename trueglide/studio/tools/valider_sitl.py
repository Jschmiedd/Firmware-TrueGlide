#!/usr/bin/env python3
"""Colle dans le firmware (SITL) les commandes produites par TrueGlide Studio et vérifie :
- qu'aucune n'est refusée (« ERROR ») ;
- que les PID calculés par le firmware après « simplified_tuning apply » sont ceux affichés par Studio ;
- que la mission relue par « waypoint » est identique à celle générée.
Le SITL n'a pas de DShot : les réglages DShot / RPM / ralenti dynamique sont signalés « absents du SITL ».
Prérequis : make TARGET=SITL. Usage : python3 trueglide/studio/tools/valider_sitl.py"""
import json, re, subprocess, sys
from pathlib import Path

ICI = Path(__file__).resolve().parent
sys.path.insert(0, str(ICI.parents[1] / 'sitl_bench'))
from msp_tool import Sitl  # noqa: E402

donnees = json.loads(subprocess.check_output(['node', str(ICI / 'cas_validation.js')]))
sitl = Sitl(fresh=True)
echecs = 0
try:
    connus = set(re.findall(r'^([a-z0-9_]+) = ', sitl.cli('get'), re.M))
    for cas in donnees['cas']:
        lignes = [l for l in cas['cli'] if not l.startswith('set ') or l.split()[1] in connus]
        absents = sorted(l.split()[1] for l in cas['cli'] if l.startswith('set ') and l.split()[1] not in connus)
        sortie = sitl.cli(*(lignes + ['get p_roll', 'get i_roll', 'get d_roll', 'get f_roll', 'get d_max_roll',
                                      'get p_pitch', 'get i_pitch', 'get d_pitch', 'get f_pitch', 'get p_yaw', 'get f_yaw']))
        erreurs = [l for l in sortie.splitlines() if 'ERROR' in l]
        lu = {k: int(v) for k, v in re.findall(r'^([pidf]_(?:roll|pitch|yaw)|d_max_roll) = (\d+)', sortie, re.M)}
        attendu = {'p_roll': cas['pids']['roll']['P'], 'i_roll': cas['pids']['roll']['I'], 'd_roll': cas['pids']['roll']['D'],
                   'f_roll': cas['pids']['roll']['F'], 'd_max_roll': cas['pids']['roll']['Dmax'],
                   'p_pitch': cas['pids']['pitch']['P'], 'i_pitch': cas['pids']['pitch']['I'], 'd_pitch': cas['pids']['pitch']['D'],
                   'f_pitch': cas['pids']['pitch']['F'], 'p_yaw': cas['pids']['yaw']['P'], 'f_yaw': cas['pids']['yaw']['F']}
        diff = {k: (attendu[k], lu.get(k)) for k in attendu if lu.get(k) != attendu[k]}
        ok = not erreurs and not diff
        echecs += not ok
        print(('OK    ' if ok else 'ÉCHEC ') + cas['nom'] + f" : {len(lignes)} commandes acceptées, PID firmware = Studio"
              + (f" ; absents du SITL : {', '.join(absents)}" if absents else ''))
        for e in erreurs: print('      ', e)
        for k, (a, b) in diff.items(): print(f'       {k} : Studio {a}, firmware {b}')
    sortie = sitl.cli(*(donnees['nav'] + donnees['mission'] + ['waypoint']))
    erreurs = [l for l in sortie.splitlines() if 'ERROR' in l]
    relu = [l.strip() for l in sortie.splitlines() if l.strip().startswith('waypoint insert')]
    # la commande « waypoint » réaffiche chaque point au même format ; on compare la dernière liste affichée
    attendu = donnees['mission'][1:]
    relu = relu[-len(attendu):]
    # 2026.12 : le firmware ajoute <vrate> <yaw> ; aux valeurs par défaut (0 DEFAULT), le point est le même
    relu = [re.sub(r' 0 DEFAULT$', '', l) for l in relu]
    ok = not erreurs and relu == attendu
    echecs += not ok
    print(('OK    ' if ok else 'ÉCHEC ') + f'mission : {len(attendu)} points relus à l\'identique, {len(donnees["nav"])} réglages de navigation acceptés')
    if not ok:
        for e in erreurs: print('      ', e)
        for a, b in zip(attendu, relu): print('       généré :', a, '\n       relu   :', b)
    # ports : commandes « serial », « feature » et « set » acceptées, puis relues par la commande « serial ».
    # Le SITL n'a ni récepteur série, ni OSD, ni VTX : ces réglages et la fonction VTX_MSP (131072) y sont absents.
    cmds = [l for l in donnees['ports']['commandes'] if not l.startswith('set ') or l.split()[1] in connus]
    absents = sorted(l.split()[1] for l in donnees['ports']['commandes'] if l.startswith('set ') and l.split()[1] not in connus)
    sortie = sitl.cli(*(cmds + ['serial']))
    erreurs = [l for l in sortie.splitlines() if 'ERROR' in l]
    # 2026.12 : « serial » affiche les ports en « set <fonction>_uart » ; ports.js les relit en masques
    relu = {k: v['masque'] for k, v in json.loads(subprocess.check_output(['node', '-e',
        'const P=require(process.argv[1]);let t="";process.stdin.on("data",d=>t+=d).on("end",()=>'
        'console.log(JSON.stringify(P.lireSerial(t).ports)))', str(ICI.parent / 'js' / 'ports.js')],
        input=sortie, text=True)).items()}
    # fonctions sans réglage dans le SITL (pas d'ESC série ni de VTX compilés) : le firmware 2026.12 les ignore
    hors_sitl = 131072 | (0 if 'esc_sensor_uart' in connus else 1024) | (0 if 'vtx_uart' in connus else 2048 | 8192)
    sans_vtx = [k for k, v in donnees['ports']['attendu'].items()
                if relu.get(k) != v and (relu.get(k) or 0) == v & ~hors_sitl]
    diff = {k: (v, relu.get(k)) for k, v in donnees['ports']['attendu'].items() if relu.get(k) != v and k not in sans_vtx}
    ok = not erreurs and not diff
    echecs += not ok
    print(('OK    ' if ok else 'ÉCHEC ') + f"ports : {len(cmds)} commandes acceptées, "
          f"{len(donnees['ports']['attendu']) - len(sans_vtx)} ports relus avec la bonne fonction"
          + (f" ; absents du SITL : {', '.join(absents)}" if absents else '')
          + (f" ; fonction absente du SITL (VTX, ESC série) sur {', '.join(sans_vtx)}" if sans_vtx else ''))
    for e in erreurs: print('      ', e)
    for k, (a, b) in diff.items(): print(f'       {k} : Studio {a}, firmware {b}')
finally:
    sitl.close()
sys.exit(1 if echecs else 0)
